CREATE INDEX IF NOT EXISTS purchase_invoices_supplier_fk_idx
  ON public.purchase_invoices(supplier_id, organization_id);
CREATE INDEX IF NOT EXISTS purchase_invoices_cycle_fk_idx
  ON public.purchase_invoices(cycle_id, organization_id);
CREATE INDEX IF NOT EXISTS purchase_invoices_journal_fk_idx
  ON public.purchase_invoices(journal_entry_id, organization_id);
CREATE INDEX IF NOT EXISTS purchase_invoices_partner_fk_idx
  ON public.purchase_invoices(partner_id, organization_id);
CREATE INDEX IF NOT EXISTS purchase_invoices_created_by_fk_idx
  ON public.purchase_invoices(created_by);
CREATE INDEX IF NOT EXISTS purchase_invoice_lines_parent_fk_idx
  ON public.purchase_invoice_lines(purchase_invoice_id, organization_id);
CREATE INDEX IF NOT EXISTS purchase_invoice_lines_item_fk_idx
  ON public.purchase_invoice_lines(item_id, organization_id);
CREATE INDEX IF NOT EXISTS purchase_invoice_lines_warehouse_fk_idx
  ON public.purchase_invoice_lines(warehouse_id, organization_id);
CREATE INDEX IF NOT EXISTS purchase_invoice_lines_account_fk_idx
  ON public.purchase_invoice_lines(inventory_account_id, organization_id);
