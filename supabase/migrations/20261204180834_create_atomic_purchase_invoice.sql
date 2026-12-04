-- Atomic supplier purchase invoice: stock receipt + journal + audit in one transaction.
-- Supported settlement in this first slice: supplier credit and direct partner funding.
-- Company cash/bank settlement is deliberately excluded until cloud treasury accounts exist.

ALTER TABLE public.inventory_items
  ADD COLUMN IF NOT EXISTS inventory_account_key text
  CHECK (inventory_account_key IS NULL OR inventory_account_key IN
    ('feed_inventory','medicine_inventory','supplies_inventory'));

COMMENT ON COLUMN public.inventory_items.inventory_account_key IS
  'Finance-controlled mapping to the inventory GL account used by purchase receipt posting. NULL blocks cloud purchase posting until configured.';

CREATE OR REPLACE FUNCTION private.guard_inventory_item_account_mapping()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.inventory_account_key IS NOT NULL
       AND NOT private.has_org_role(NEW.organization_id, ARRAY['owner','admin','accountant']) THEN
      RAISE EXCEPTION 'Only finance roles may configure an inventory account mapping';
    END IF;
  ELSIF NEW.inventory_account_key IS DISTINCT FROM OLD.inventory_account_key
        AND NOT private.has_org_role(NEW.organization_id, ARRAY['owner','admin','accountant']) THEN
    RAISE EXCEPTION 'Only finance roles may change an inventory account mapping';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS inventory_item_account_mapping_guard ON public.inventory_items;
CREATE TRIGGER inventory_item_account_mapping_guard
BEFORE INSERT OR UPDATE OF inventory_account_key ON public.inventory_items
FOR EACH ROW EXECUTE FUNCTION private.guard_inventory_item_account_mapping();

REVOKE ALL ON FUNCTION private.guard_inventory_item_account_mapping() FROM PUBLIC, anon, authenticated;

CREATE TABLE public.purchase_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  invoice_number text NOT NULL CHECK (length(trim(invoice_number)) BETWEEN 1 AND 80),
  invoice_date date NOT NULL,
  supplier_id uuid NOT NULL,
  supplier_name_snapshot text NOT NULL,
  cycle_id uuid,
  notes text,
  total_amount numeric(20,2) NOT NULL CHECK (total_amount > 0),
  partner_capital_amount numeric(20,2) NOT NULL DEFAULT 0 CHECK (partner_capital_amount >= 0),
  outstanding_amount numeric(20,2) GENERATED ALWAYS AS (total_amount - partner_capital_amount) STORED,
  partner_id uuid,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','posted')),
  journal_entry_id uuid NOT NULL,
  idempotency_key uuid NOT NULL,
  request_payload jsonb NOT NULL,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  UNIQUE (organization_id, invoice_number),
  UNIQUE (organization_id, idempotency_key),
  FOREIGN KEY (supplier_id, organization_id) REFERENCES public.suppliers(id, organization_id) ON DELETE RESTRICT,
  FOREIGN KEY (cycle_id, organization_id) REFERENCES public.production_cycles(id, organization_id) ON DELETE RESTRICT,
  FOREIGN KEY (partner_id, organization_id) REFERENCES public.partners(id, organization_id) ON DELETE RESTRICT,
  FOREIGN KEY (journal_entry_id, organization_id) REFERENCES public.journal_entries(id, organization_id) ON DELETE RESTRICT,
  CHECK (partner_capital_amount <= total_amount),
  CHECK ((partner_capital_amount = 0 AND partner_id IS NULL) OR (partner_capital_amount > 0 AND partner_id IS NOT NULL))
);

CREATE TABLE public.purchase_invoice_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  purchase_invoice_id uuid NOT NULL,
  line_number integer NOT NULL CHECK (line_number > 0),
  item_id uuid NOT NULL,
  item_code_snapshot text NOT NULL,
  item_name_snapshot text NOT NULL,
  unit_snapshot text NOT NULL,
  warehouse_id uuid NOT NULL,
  warehouse_name_snapshot text NOT NULL,
  quantity numeric(20,3) NOT NULL CHECK (quantity > 0),
  unit_cost numeric(20,4) NOT NULL CHECK (unit_cost >= 0),
  line_total numeric(20,2) GENERATED ALWAYS AS (round(quantity * unit_cost, 2)) STORED,
  inventory_account_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (purchase_invoice_id, line_number),
  FOREIGN KEY (purchase_invoice_id, organization_id) REFERENCES public.purchase_invoices(id, organization_id) ON DELETE RESTRICT,
  FOREIGN KEY (item_id, organization_id) REFERENCES public.inventory_items(id, organization_id) ON DELETE RESTRICT,
  FOREIGN KEY (warehouse_id, organization_id) REFERENCES public.warehouses(id, organization_id) ON DELETE RESTRICT,
  FOREIGN KEY (inventory_account_id, organization_id) REFERENCES public.accounts(id, organization_id) ON DELETE RESTRICT
);

CREATE INDEX purchase_invoices_org_date_idx ON public.purchase_invoices(organization_id, invoice_date DESC);
CREATE INDEX purchase_invoices_supplier_date_idx ON public.purchase_invoices(organization_id, supplier_id, invoice_date DESC);
CREATE INDEX purchase_invoice_lines_item_idx ON public.purchase_invoice_lines(organization_id, item_id, purchase_invoice_id);

ALTER TABLE public.purchase_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_invoice_lines ENABLE ROW LEVEL SECURITY;

CREATE POLICY purchase_invoices_select_finance
ON public.purchase_invoices FOR SELECT TO authenticated
USING ((SELECT private.has_org_role(organization_id, ARRAY['owner','admin','accountant']::text[])));

CREATE POLICY purchase_invoice_lines_select_finance
ON public.purchase_invoice_lines FOR SELECT TO authenticated
USING ((SELECT private.has_org_role(organization_id, ARRAY['owner','admin','accountant']::text[])));

REVOKE ALL ON TABLE public.purchase_invoices, public.purchase_invoice_lines FROM anon, authenticated;
GRANT SELECT ON TABLE public.purchase_invoices, public.purchase_invoice_lines TO authenticated;

CREATE OR REPLACE FUNCTION public.create_purchase_invoice(p_request jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, auth, pg_temp
AS $$
DECLARE
  v_org uuid;
  v_user uuid := auth.uid();
  v_idempotency uuid;
  v_existing public.purchase_invoices%rowtype;
  v_invoice_id uuid := gen_random_uuid();
  v_journal_id uuid := gen_random_uuid();
  v_invoice_number text;
  v_invoice_date date;
  v_supplier_id uuid;
  v_supplier_name text;
  v_cycle_id uuid;
  v_partner_id uuid;
  v_partner_amount numeric(20,2) := 0;
  v_total numeric(20,2) := 0;
  v_line_total numeric(20,2);
  v_quantity numeric(20,3);
  v_unit_cost numeric(20,4);
  v_period_id uuid;
  v_currency char(3);
  v_item record;
  v_warehouse record;
  v_account record;
  v_line jsonb;
  v_line_no integer;
  v_line_count integer;
  v_notes text;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF jsonb_typeof(p_request) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Purchase request must be a JSON object';
  END IF;

  v_org := NULLIF(p_request->>'organization_id','')::uuid;
  v_idempotency := NULLIF(p_request->>'idempotency_key','')::uuid;
  v_invoice_number := NULLIF(trim(p_request->>'invoice_number'),'');
  v_invoice_date := NULLIF(p_request->>'invoice_date','')::date;
  v_supplier_id := NULLIF(p_request->>'supplier_id','')::uuid;
  v_cycle_id := NULLIF(p_request->>'cycle_id','')::uuid;
  v_partner_id := NULLIF(p_request->>'partner_id','')::uuid;
  IF NULLIF(p_request->>'partner_capital_amount','') IS NOT NULL
     AND NULLIF(p_request->>'partner_capital_amount','') !~ '^[0-9]+([.][0-9]{1,2})?$' THEN
    RAISE EXCEPTION 'partner_capital_amount supports at most two decimal places';
  END IF;
  v_partner_amount := COALESCE(NULLIF(p_request->>'partner_capital_amount','')::numeric,0);
  v_notes := NULLIF(trim(p_request->>'notes'),'');
  v_line_count := CASE WHEN jsonb_typeof(p_request->'lines') = 'array'
    THEN jsonb_array_length(p_request->'lines') ELSE 0 END;

  IF v_org IS NULL OR NOT private.has_org_role(v_org, ARRAY['owner','admin','accountant']) THEN
    RAISE EXCEPTION 'Not authorized for purchase invoices in this organization';
  END IF;
  IF v_idempotency IS NULL THEN
    RAISE EXCEPTION 'A UUID idempotency_key is required';
  END IF;
  IF v_invoice_number IS NULL OR length(v_invoice_number) > 80 THEN
    RAISE EXCEPTION 'A supplier invoice number (maximum 80 characters) is required';
  END IF;
  IF v_invoice_date IS NULL THEN
    RAISE EXCEPTION 'A valid invoice_date is required';
  END IF;
  IF v_supplier_id IS NULL THEN
    RAISE EXCEPTION 'A supplier is required';
  END IF;
  IF v_line_count < 1 OR v_line_count > 100 THEN
    RAISE EXCEPTION 'A purchase invoice must contain between 1 and 100 lines';
  END IF;
  IF v_partner_amount < 0 THEN
    RAISE EXCEPTION 'partner_capital_amount cannot be negative';
  END IF;
  IF v_notes IS NOT NULL AND length(v_notes) > 2000 THEN
    RAISE EXCEPTION 'Purchase notes cannot exceed 2000 characters';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_org::text || ':' || v_idempotency::text, 0)
  );

  SELECT * INTO v_existing
  FROM public.purchase_invoices
  WHERE organization_id = v_org AND idempotency_key = v_idempotency
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.request_payload IS DISTINCT FROM p_request THEN
      RAISE EXCEPTION 'Idempotency key was already used with a different purchase payload';
    END IF;
    RETURN jsonb_build_object(
      'purchase_invoice_id', v_existing.id,
      'invoice_number', v_existing.invoice_number,
      'journal_entry_id', v_existing.journal_entry_id,
      'total_amount', v_existing.total_amount,
      'partner_capital_amount', v_existing.partner_capital_amount,
      'outstanding_amount', v_existing.outstanding_amount,
      'status', v_existing.status,
      'idempotent_replay', true
    );
  END IF;

  SELECT s.name INTO v_supplier_name
  FROM public.suppliers s
  WHERE s.id = v_supplier_id AND s.organization_id = v_org AND s.is_active
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Supplier is missing, inactive, or belongs to another organization';
  END IF;

  IF v_cycle_id IS NOT NULL THEN
    PERFORM 1
    FROM public.production_cycles c
    WHERE c.id = v_cycle_id AND c.organization_id = v_org
      AND c.status IN ('planned','active')
    FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Cycle is missing, closed, cancelled, or belongs to another organization';
    END IF;
  END IF;

  IF v_partner_amount > 0 THEN
    IF v_partner_id IS NULL THEN
      RAISE EXCEPTION 'partner_id is required when a partner funds part of the invoice';
    END IF;
    PERFORM 1
    FROM public.partners p
    WHERE p.id = v_partner_id AND p.organization_id = v_org AND p.is_active
    FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Partner is missing, inactive, or belongs to another organization';
    END IF;
  ELSIF v_partner_id IS NOT NULL THEN
    RAISE EXCEPTION 'partner_id must be omitted when partner_capital_amount is zero';
  END IF;

  FOR v_line, v_line_no IN
    SELECT value, ordinality::integer
    FROM jsonb_array_elements(p_request->'lines') WITH ORDINALITY AS x(value, ordinality)
  LOOP
    IF COALESCE(v_line->>'item_id','') !~* '^[0-9a-f-]{36}$'
       OR COALESCE(v_line->>'warehouse_id','') !~* '^[0-9a-f-]{36}$'
       OR COALESCE(v_line->>'quantity','') !~ '^[0-9]+([.][0-9]{1,3})?$'
       OR COALESCE(v_line->>'unit_cost','') !~ '^[0-9]+([.][0-9]{1,4})?$' THEN
      RAISE EXCEPTION 'Invalid item, warehouse, quantity, or unit_cost on line %', v_line_no;
    END IF;

    v_quantity := (v_line->>'quantity')::numeric;
    v_unit_cost := (v_line->>'unit_cost')::numeric;
    IF v_quantity <= 0 OR v_unit_cost < 0 THEN
      RAISE EXCEPTION 'Quantity must be positive and unit cost cannot be negative on line %', v_line_no;
    END IF;

    SELECT i.id, i.code, i.name, i.unit, i.inventory_account_key
    INTO v_item
    FROM public.inventory_items i
    WHERE i.id = (v_line->>'item_id')::uuid
      AND i.organization_id = v_org AND i.is_active
    FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Inventory item is missing, inactive, or belongs to another organization on line %', v_line_no;
    END IF;
    IF v_item.inventory_account_key IS NULL THEN
      RAISE EXCEPTION 'Inventory item % has no finance-approved inventory account mapping', v_item.name;
    END IF;

    SELECT w.id, w.name INTO v_warehouse
    FROM public.warehouses w
    WHERE w.id = (v_line->>'warehouse_id')::uuid
      AND w.organization_id = v_org AND w.is_active
    FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Warehouse is missing, inactive, or belongs to another organization on line %', v_line_no;
    END IF;

    SELECT a.id INTO v_account
    FROM public.accounts a
    WHERE a.organization_id = v_org
      AND a.system_key = v_item.inventory_account_key
      AND a.is_active AND a.is_postable
    FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The configured inventory account % is missing or not postable', v_item.inventory_account_key;
    END IF;

    v_line_total := round(v_quantity * v_unit_cost, 2);
    v_total := v_total + v_line_total;
  END LOOP;

  v_total := round(v_total, 2);
  IF v_total <= 0 THEN
    RAISE EXCEPTION 'Purchase invoice total must be greater than zero';
  END IF;
  IF v_partner_amount > v_total THEN
    RAISE EXCEPTION 'Partner capital amount cannot exceed the invoice total';
  END IF;

  SELECT o.base_currency INTO v_currency
  FROM public.organizations o WHERE o.id = v_org;

  SELECT ap.id INTO v_period_id
  FROM public.accounting_periods ap
  WHERE ap.organization_id = v_org
    AND ap.status = 'open'
    AND v_invoice_date BETWEEN ap.starts_on AND ap.ends_on
  ORDER BY ap.starts_on DESC
  LIMIT 1
  FOR UPDATE;
  IF v_period_id IS NULL THEN
    RAISE EXCEPTION 'No open accounting period covers the purchase invoice date';
  END IF;

  INSERT INTO public.journal_entries(
    id, organization_id, entry_date, accounting_period_id, description,
    source_module, source_table, source_record_id, status, currency_code,
    exchange_rate, idempotency_key, created_by
  ) VALUES (
    v_journal_id, v_org, v_invoice_date, v_period_id, 'Purchase invoice ' || v_invoice_number,
    'purchases', 'purchase_invoices', v_invoice_id, 'draft', v_currency,
    1, 'purchase-invoice:' || v_idempotency::text, v_user
  );

  INSERT INTO public.purchase_invoices(
    id, organization_id, invoice_number, invoice_date, supplier_id, supplier_name_snapshot,
    cycle_id, notes, total_amount, partner_capital_amount, partner_id, status,
    journal_entry_id, idempotency_key, request_payload, created_by
  ) VALUES (
    v_invoice_id, v_org, v_invoice_number, v_invoice_date, v_supplier_id, v_supplier_name,
    v_cycle_id, v_notes, v_total, v_partner_amount, v_partner_id, 'draft',
    v_journal_id, v_idempotency, p_request, v_user
  );

  FOR v_line, v_line_no IN
    SELECT value, ordinality::integer
    FROM jsonb_array_elements(p_request->'lines') WITH ORDINALITY AS x(value, ordinality)
  LOOP
    v_quantity := (v_line->>'quantity')::numeric;
    v_unit_cost := (v_line->>'unit_cost')::numeric;

    SELECT i.id, i.code, i.name, i.unit, i.inventory_account_key
    INTO v_item
    FROM public.inventory_items i
    WHERE i.id = (v_line->>'item_id')::uuid AND i.organization_id = v_org;

    SELECT w.id, w.name INTO v_warehouse
    FROM public.warehouses w
    WHERE w.id = (v_line->>'warehouse_id')::uuid AND w.organization_id = v_org;

    SELECT a.id INTO v_account
    FROM public.accounts a
    WHERE a.organization_id = v_org AND a.system_key = v_item.inventory_account_key
      AND a.is_active AND a.is_postable;

    INSERT INTO public.purchase_invoice_lines(
      organization_id, purchase_invoice_id, line_number, item_id,
      item_code_snapshot, item_name_snapshot, unit_snapshot,
      warehouse_id, warehouse_name_snapshot, quantity, unit_cost, inventory_account_id
    ) VALUES (
      v_org, v_invoice_id, v_line_no, v_item.id,
      v_item.code, v_item.name, v_item.unit,
      v_warehouse.id, v_warehouse.name, v_quantity, v_unit_cost, v_account.id
    );

    INSERT INTO public.stock_movements(
      organization_id, item_id, warehouse_id, movement_date, direction,
      movement_type, quantity, unit_cost, cycle_id, reference_type,
      reference_id, idempotency_key, notes, created_by
    ) VALUES (
      v_org, v_item.id, v_warehouse.id, v_invoice_date, 'in',
      'purchase_receipt', v_quantity, v_unit_cost, v_cycle_id, 'purchase_invoice',
      v_invoice_id, 'purchase-invoice:' || v_invoice_id::text || ':line:' || v_line_no::text,
      COALESCE(v_notes, 'Purchase invoice ' || v_invoice_number), v_user
    );

    v_line_total := round(v_quantity * v_unit_cost, 2);
    IF v_line_total > 0 THEN
      INSERT INTO public.journal_lines(
        organization_id, journal_entry_id, line_number, account_id, description,
        debit, credit, currency_code
      ) VALUES (
        v_org, v_journal_id, v_line_no, v_account.id,
        'Inventory receipt: ' || v_item.name, v_line_total, 0, v_currency
      );
    END IF;
  END LOOP;

  IF v_partner_amount > 0 THEN
    SELECT a.id INTO v_account
    FROM public.accounts a
    WHERE a.organization_id = v_org AND a.system_key = 'partner_capital'
      AND a.is_active AND a.is_postable
    FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Partner capital account is missing or not postable';
    END IF;

    INSERT INTO public.journal_lines(
      organization_id, journal_entry_id, line_number, account_id, description,
      debit, credit, currency_code, party_type, party_id
    ) VALUES (
      v_org, v_journal_id, v_line_count + 1, v_account.id,
      'Partner-funded purchase invoice ' || v_invoice_number,
      0, v_partner_amount, v_currency, 'partner', v_partner_id
    );
  END IF;

  IF v_total - v_partner_amount > 0 THEN
    SELECT a.id INTO v_account
    FROM public.accounts a
    WHERE a.organization_id = v_org AND a.system_key = 'supplier_payables'
      AND a.is_active AND a.is_postable
    FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Supplier payable account is missing or not postable';
    END IF;

    INSERT INTO public.journal_lines(
      organization_id, journal_entry_id, line_number, account_id, description,
      debit, credit, currency_code, party_type, party_id
    ) VALUES (
      v_org, v_journal_id, v_line_count + 2, v_account.id,
      'Supplier payable: ' || v_supplier_name,
      0, v_total - v_partner_amount, v_currency, 'supplier', v_supplier_id
    );
  END IF;

  PERFORM public.post_journal_entry(v_journal_id);

  UPDATE public.purchase_invoices
  SET status = 'posted'
  WHERE id = v_invoice_id AND organization_id = v_org;

  INSERT INTO public.audit_logs(
    organization_id, actor_user_id, action, entity_type, entity_id, details
  ) VALUES (
    v_org, v_user, 'purchase_invoice.posted', 'purchase_invoice', v_invoice_id,
    jsonb_build_object(
      'invoice_number', v_invoice_number,
      'supplier_id', v_supplier_id,
      'total_amount', v_total,
      'partner_capital_amount', v_partner_amount,
      'outstanding_amount', v_total - v_partner_amount,
      'journal_entry_id', v_journal_id,
      'line_count', v_line_count
    )
  );

  RETURN jsonb_build_object(
    'purchase_invoice_id', v_invoice_id,
    'invoice_number', v_invoice_number,
    'journal_entry_id', v_journal_id,
    'total_amount', v_total,
    'partner_capital_amount', v_partner_amount,
    'outstanding_amount', v_total - v_partner_amount,
    'status', 'posted',
    'idempotent_replay', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_purchase_invoice(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_purchase_invoice(jsonb) TO authenticated;
