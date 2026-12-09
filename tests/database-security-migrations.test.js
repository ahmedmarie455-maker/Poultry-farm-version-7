const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const migration = name => fs.readFileSync("supabase/migrations/" + name, "utf8");

test("public SECURITY DEFINER RPCs use a restricted search_path", () => {
  const sql = migration("20261204173317_harden_security_definer_search_path.sql");
  for (const signature of [
    "public.create_organization(text, text)",
    "public.post_journal_entry(uuid)",
    "public.reverse_journal_entry(uuid, date, text)"
  ]) {
    assert.ok(sql.includes("ALTER FUNCTION " + signature), "missing hardening for " + signature);
  }
  assert.equal((sql.match(/SET search_path = pg_catalog, auth, pg_temp/gi) || []).length, 3);
});

test("remaining public and private application functions exclude public from search_path", () => {
  const publicSql = migration("20261204173545_harden_remaining_function_search_paths.sql");
  const privateSql = migration("20261204173622_harden_private_function_search_paths.sql");
  for (const signature of [
    "public.guard_journal_entry_mutation()",
    "public.guard_journal_line_mutation()",
    "public.start_production_cycle(uuid, date, integer)"
  ]) assert.ok(publicSql.includes("ALTER FUNCTION " + signature));
  for (const signature of [
    "private.has_org_role(uuid, text[])",
    "private.seed_default_chart_of_accounts(uuid)",
    "private.prevent_cycle_shed_change()",
    "private.set_updated_at()"
  ]) assert.ok(privateSql.includes("ALTER FUNCTION " + signature));
  assert.doesNotMatch(publicSql + privateSql, /search_path\s*=\s*[^;]*\bpublic\b/i);
});

test("trigger functions are internal-only and cycle start requires authentication", () => {
  const sql = migration("20261204173731_restrict_trigger_function_execution.sql");
  for (const signature of [
    "public.guard_journal_entry_mutation()",
    "public.guard_journal_line_mutation()",
    "private.prevent_cycle_shed_change()",
    "private.set_updated_at()"
  ]) {
    assert.match(sql, new RegExp("REVOKE EXECUTE ON FUNCTION " + signature.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + " FROM PUBLIC, anon, authenticated"));
  }
  assert.match(sql, /REVOKE EXECUTE ON FUNCTION public\.start_production_cycle\(uuid, date, integer\) FROM PUBLIC, anon/i);
});


test("partner ownership and profit-share data is visible only to finance roles", () => {
  const sql = migration("20261204175231_restrict_partner_financial_visibility.sql");
  assert.match(sql, /DROP POLICY IF EXISTS partners_select_member/i);
  assert.match(sql, /CREATE POLICY partners_select_finance/i);
  assert.match(sql, /ARRAY\['owner','admin','accountant'\]::text\[\]/);
  assert.doesNotMatch(sql, /has_org_role\(organization_id, NULL\)/i);
});


test("chart of accounts and journal data are finance-role only", () => {
  const sql = migration("20261204175330_restrict_financial_read_visibility.sql");
  for (const [oldName, newName] of [
    ["accounts_select_member", "accounts_select_finance"],
    ["periods_select_member", "periods_select_finance"],
    ["journals_select_member", "journals_select_finance"],
    ["lines_select_member", "lines_select_finance"]
  ]) {
    assert.match(sql, new RegExp("DROP POLICY IF EXISTS " + oldName));
    assert.match(sql, new RegExp("CREATE POLICY " + newName));
  }
  assert.equal((sql.match(/ARRAY\['owner','admin','accountant'\]::text\[\]/g) || []).length, 4);
});


test("journal posting safely returns success when a committed post is retried", () => {
  const sql = migration("20261204180145_make_journal_posting_idempotent.sql");
  assert.match(sql, /SELECT \* INTO v_entry[\s\S]*?FOR UPDATE/i);
  assert.match(sql, /IF NOT public\.has_org_role\(v_entry\.organization_id, ARRAY\['owner','admin','accountant'\]\)/);
  assert.match(sql, /IF v_entry\.status = 'posted' THEN\s+RETURN p_entry_id;\s+END IF;/);
  assert.match(sql, /IF v_entry\.status <> 'draft' THEN/);
  assert.match(sql, /'journal\.posted'/);
  assert.match(sql, /SET search_path = pg_catalog, auth, pg_temp/);
});


test("atomic purchase migration uses finance-controlled mappings and server-side posting", () => {
  const sql = migration("20261204180834_create_atomic_purchase_invoice.sql");
  assert.match(sql, /inventory_account_key IS NULL OR inventory_account_key IN/);
  assert.match(sql, /guard_inventory_item_account_mapping/);
  assert.match(sql, /CREATE TABLE public\.purchase_invoices/);
  assert.match(sql, /CREATE TABLE public\.purchase_invoice_lines/);
  assert.match(sql, /UNIQUE \(organization_id, idempotency_key\)/);
  assert.match(sql, /request_payload jsonb NOT NULL/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.create_purchase_invoice\(p_request jsonb\)/);
  assert.match(sql, /pg_advisory_xact_lock/);
  assert.match(sql, /v_existing\.request_payload IS DISTINCT FROM p_request/);
  assert.match(sql, /public\.post_journal_entry\(v_journal_id\)/);
  assert.match(sql, /'purchase_invoice\.posted'/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.create_purchase_invoice\(jsonb\) FROM PUBLIC, anon/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.create_purchase_invoice\(jsonb\) TO authenticated/);
  assert.doesNotMatch(sql, /GRANT (?:INSERT|UPDATE|DELETE) ON TABLE public\.purchase_invoices/i);
});


test("purchase invoice foreign keys are covered by supporting indexes", () => {
  const sql = migration("20261204181433_index_purchase_invoice_foreign_keys.sql");
  const expected = [
    "purchase_invoices_supplier_fk_idx",
    "purchase_invoices_cycle_fk_idx",
    "purchase_invoices_journal_fk_idx",
    "purchase_invoices_partner_fk_idx",
    "purchase_invoices_created_by_fk_idx",
    "purchase_invoice_lines_parent_fk_idx",
    "purchase_invoice_lines_item_fk_idx",
    "purchase_invoice_lines_warehouse_fk_idx",
    "purchase_invoice_lines_account_fk_idx"
  ];
  for (const name of expected) assert.match(sql, new RegExp("CREATE INDEX IF NOT EXISTS " + name));
});


test("inventory account mapping can only be changed through an authenticated finance RPC", () => {
  const sql = migration("20261204181618_add_inventory_account_mapping_rpc.sql");
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.set_inventory_item_account_mapping/);
  assert.match(sql, /private\.has_org_role\(p_organization_id, ARRAY\['owner','admin','accountant'\]/);
  assert.match(sql, /'feed_inventory','medicine_inventory','supplies_inventory'/);
  assert.match(sql, /UPDATE public\.inventory_items/);
  assert.match(sql, /inventory_item\.account_mapped/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.set_inventory_item_account_mapping\(uuid, uuid, text\) FROM PUBLIC, anon/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.set_inventory_item_account_mapping\(uuid, uuid, text\) TO authenticated/);
});


test("purchase partner-funded amount precision is enforced by a database trigger", () => {
  const sql = migration("20261204182233_guard_purchase_partner_amount_precision.sql");
  assert.match(sql, /CREATE OR REPLACE FUNCTION private\.guard_purchase_partner_amount_precision/);
  assert.match(sql, /v_raw_amount !~ '\^\[0-9\]\+\(\[\.\]\[0-9\]\{1,2\}\)\?\$'/);
  assert.match(sql, /v_parsed_amount <> NEW\.partner_capital_amount/);
  assert.match(sql, /BEFORE INSERT OR UPDATE OF request_payload, partner_capital_amount/);
  assert.match(sql, /REVOKE ALL ON FUNCTION private\.guard_purchase_partner_amount_precision\(\) FROM PUBLIC, anon, authenticated/);
});

test("unused SECURITY DEFINER journal RPCs cannot be called directly by authenticated users", () => {
  const sql = migration("20261206091855_revoke_unused_security_definer_rpcs.sql");
  assert.ok(sql.includes("REVOKE EXECUTE ON FUNCTION public.post_journal_entry(uuid) FROM authenticated"));
  assert.ok(sql.includes("REVOKE EXECUTE ON FUNCTION public.reverse_journal_entry(uuid, date, text) FROM authenticated"));
});


test("organization creation SECURITY DEFINER RPC is not browser-callable", () => {
  const sql = migration("20261206092522_revoke_unused_create_organization_rpc.sql");
  assert.ok(sql.includes("REVOKE EXECUTE ON FUNCTION public.create_organization(text, text) FROM PUBLIC, anon, authenticated;"));
});

test("future public functions are not executable by public or anonymous roles by default", () => {
  const sql = migration("20261206113300_harden_public_function_default_privileges.sql");
  assert.match(sql, /ALTER DEFAULT PRIVILEGES FOR ROLE postgres\s+REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC/i);
  assert.match(sql, /ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public\s+REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated/i);
  assert.doesNotMatch(sql, /REVOKE EXECUTE ON ALL FUNCTIONS/i);
});


test("authenticated purchase RPCs are deliberate SECURITY DEFINER gateways with fixed paths and organization-role checks", () => {
  const purchase = migration("20261204180834_create_atomic_purchase_invoice.sql");
  const mapping = migration("20261204181618_add_inventory_account_mapping_rpc.sql");

  for (const sql of [purchase, mapping]) {
    assert.match(sql, /SECURITY DEFINER/);
    assert.match(sql, /SET search_path = pg_catalog, auth, pg_temp/);
    assert.match(sql, /REVOKE ALL ON FUNCTION public\./);
    assert.match(sql, /FROM PUBLIC, anon/);
    assert.match(sql, /GRANT EXECUTE ON FUNCTION public\./);
    assert.match(sql, /TO authenticated/);
    assert.doesNotMatch(sql, /SET search_path\s*=\s*[^;]*\bpublic\b/i);
  }

  assert.match(purchase, /IF v_user IS NULL THEN\s+RAISE EXCEPTION 'Authentication required'/);
  assert.match(purchase, /private\.has_org_role\(v_org, ARRAY\['owner','admin','accountant'\]\)/);
  assert.match(mapping, /IF auth\.uid\(\) IS NULL THEN\s+RAISE EXCEPTION 'Authentication required'/);
  assert.match(mapping, /private\.has_org_role\(p_organization_id, ARRAY\['owner','admin','accountant'\]/);
});

test("inventory account mapping column cannot be written directly by authenticated users", () => {
  const sql = migration("20261204184700_restrict_inventory_item_mapping_column.sql");
  assert.match(sql, /REVOKE INSERT, UPDATE ON TABLE public\.inventory_items FROM authenticated/);
  const insertGrant = sql.match(/GRANT INSERT\s*\(([\s\S]*?)\)\s*ON TABLE public\.inventory_items/i);
  const updateGrant = sql.match(/GRANT UPDATE\s*\(([\s\S]*?)\)\s*ON TABLE public\.inventory_items/i);
  assert.ok(insertGrant, "column-scoped INSERT grant must exist");
  assert.ok(updateGrant, "column-scoped UPDATE grant must exist");
  assert.doesNotMatch(insertGrant[1] + updateGrant[1], /inventory_account_key/i);
});
