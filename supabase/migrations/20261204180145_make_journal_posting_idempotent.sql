CREATE OR REPLACE FUNCTION public.post_journal_entry(p_entry_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, auth, pg_temp
AS $$
DECLARE
  v_entry public.journal_entries%rowtype;
  v_period public.accounting_periods%rowtype;
  v_currency char(3);
  v_count integer;
  v_debits numeric(20,2);
  v_credits numeric(20,2);
  v_invalid integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_entry
  FROM public.journal_entries
  WHERE id = p_entry_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Journal entry not found';
  END IF;

  IF NOT public.has_org_role(v_entry.organization_id, ARRAY['owner','admin','accountant']) THEN
    RAISE EXCEPTION 'Not authorized to post journals';
  END IF;

  -- A retry after a committed post (for example, a lost network response)
  -- is successful and does not create another posting or audit event.
  IF v_entry.status = 'posted' THEN
    RETURN p_entry_id;
  END IF;

  IF v_entry.status <> 'draft' THEN
    RAISE EXCEPTION 'Only draft journals can be posted';
  END IF;

  SELECT base_currency INTO v_currency
  FROM public.organizations
  WHERE id = v_entry.organization_id;

  IF v_entry.currency_code <> v_currency OR v_entry.exchange_rate <> 1 THEN
    RAISE EXCEPTION 'Foreign currency posting is not enabled; base currency is %', v_currency;
  END IF;

  SELECT * INTO v_period
  FROM public.accounting_periods
  WHERE id = v_entry.accounting_period_id
    AND organization_id = v_entry.organization_id
  FOR UPDATE;

  IF NOT FOUND OR v_period.status <> 'open' THEN
    RAISE EXCEPTION 'Accounting period is missing or not open';
  END IF;

  IF v_entry.entry_date NOT BETWEEN v_period.starts_on AND v_period.ends_on THEN
    RAISE EXCEPTION 'Journal date is outside accounting period';
  END IF;

  SELECT count(*), coalesce(sum(debit),0), coalesce(sum(credit),0)
  INTO v_count, v_debits, v_credits
  FROM public.journal_lines
  WHERE journal_entry_id = p_entry_id;

  IF v_count < 2 OR v_debits <= 0 OR v_debits <> v_credits THEN
    RAISE EXCEPTION 'Journal is not balanced (lines %, debits %, credits %)', v_count, v_debits, v_credits;
  END IF;

  SELECT count(*) INTO v_invalid
  FROM public.journal_lines l
  JOIN public.accounts a ON a.id = l.account_id AND a.organization_id = l.organization_id
  WHERE l.journal_entry_id = p_entry_id
    AND (NOT a.is_active OR NOT a.is_postable OR l.currency_code <> v_currency);

  IF v_invalid > 0 THEN
    RAISE EXCEPTION 'Journal contains inactive, non-postable or foreign-currency account lines';
  END IF;

  UPDATE public.journal_entries
  SET status = 'posted', posted_by = auth.uid(), posted_at = now()
  WHERE id = p_entry_id;

  INSERT INTO public.audit_logs(organization_id,actor_user_id,action,entity_type,entity_id,details)
  VALUES(v_entry.organization_id,auth.uid(),'journal.posted','journal_entry',p_entry_id,
    jsonb_build_object('entry_number',v_entry.entry_number,'debits',v_debits,'credits',v_credits));

  RETURN p_entry_id;
END;
$$;
