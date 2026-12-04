CREATE OR REPLACE FUNCTION private.guard_purchase_partner_amount_precision()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_raw_amount text := NULLIF(NEW.request_payload->>'partner_capital_amount','');
  v_parsed_amount numeric;
BEGIN
  IF v_raw_amount IS NOT NULL
     AND v_raw_amount !~ '^[0-9]+([.][0-9]{1,2})?$' THEN
    RAISE EXCEPTION 'partner_capital_amount supports at most two decimal places and cannot be negative';
  END IF;

  v_parsed_amount := COALESCE(v_raw_amount::numeric,0);
  IF v_parsed_amount <> NEW.partner_capital_amount THEN
    RAISE EXCEPTION 'partner_capital_amount does not match the original request payload';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS purchase_partner_amount_precision_guard ON public.purchase_invoices;
CREATE TRIGGER purchase_partner_amount_precision_guard
BEFORE INSERT OR UPDATE OF request_payload, partner_capital_amount
ON public.purchase_invoices
FOR EACH ROW EXECUTE FUNCTION private.guard_purchase_partner_amount_precision();

REVOKE ALL ON FUNCTION private.guard_purchase_partner_amount_precision() FROM PUBLIC, anon, authenticated;
