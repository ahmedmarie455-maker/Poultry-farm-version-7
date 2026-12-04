const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("js/supabase-data-layer.js", "utf8");
const context = { window: {} };
vm.runInNewContext(source, context, { filename: "supabase-data-layer.js" });

function fakeClient(options = {}) {
  const calls = [];
  const rows = {
    organization_members: [Object.prototype.hasOwnProperty.call(options, 'membership') ? options.membership : {
      id: "membership-1", organization_id: "org-1", user_id: "user-1",
      display_name: "Owner", role: "owner", is_active: true
    }],
    farms: [{ id: "farm-1", organization_id: "org-1", name: "Main farm" }],
    sheds: [{ id: "shed-1", organization_id: "org-1", name: "Shed A" }],
    production_cycles: [{ id: "cycle-1", organization_id: "org-1", cycle_code: "C-1" }],
    accounts: [{ id: "account-1", organization_id: "org-1", account_code: "1000" }],
    accounting_periods: [{ id: "period-1", organization_id: "org-1", status: "open" }],
    cycle_daily_logs: [{ id: "log-1", organization_id: "org-1", cycle_id: "cycle-1" }],
    cycle_vaccinations: [],
    cycle_checklist_items: [],
    journal_entries: [{ id: "entry-1", organization_id: "org-1", status: "posted" }],
    journal_lines: [{ id: "line-1", organization_id: "org-1", journal_entry_id: "entry-1", line_number: 1 }],
    partners: [{ id: "partner-1", organization_id: "org-1", name: "Partner One" }],
    suppliers: [{ id: "supplier-1", organization_id: "org-1", name: "Supplier One" }],
    customers: [{ id: "customer-1", organization_id: "org-1", name: "Customer One" }],
    warehouses: [{ id: "warehouse-1", organization_id: "org-1", name: "Feed Store" }],
    inventory_items: [{ id: "item-1", organization_id: "org-1", name: "Feed" }],
    stock_movements: [{ id: "movement-1", organization_id: "org-1", item_id: "item-1", warehouse_id: "warehouse-1" }],
    purchase_invoices: [{ id: "purchase-1", organization_id: "org-1", invoice_number: "PUR-1", supplier_id: "supplier-1" }],
    purchase_invoice_lines: [{ id: "purchase-line-1", organization_id: "org-1", purchase_invoice_id: "purchase-1", line_number: 1 }]
  };
  return {
    calls,
    auth: { getUser: async () => ({ data: { user: { id: "user-1", email: "owner@example.com" } }, error: null }) },
    from(table) {
      const state = { table, filters: [] };
      const builder = {
        select(columns) { state.columns = columns; return builder; },
        eq(column, value) { state.filters.push(["eq", column, value]); return builder; },
        in(column, value) { state.filters.push(["in", column, value]); return builder; },
        order(column, value) { state.order = [column, value]; return builder; },
        limit(value) { state.limit = value; return builder; },
        gte(column, value) { state.filters.push(["gte", column, value]); return builder; },
        lte(column, value) { state.filters.push(["lte", column, value]); return builder; },
        maybeSingle: async () => {
          calls.push({ ...state });
          return { data: (rows[table] || [])[0] || null, error: null };
        },
        then(resolve, reject) {
          calls.push({ ...state });
          const data = (rows[table] || []).filter(row => state.filters.every(([op, column, value]) => {
            if (op === "eq") return row[column] === value;
            if (op === "in") return value.includes(row[column]);
            if (op === "gte") return row[column] >= value;
            if (op === "lte") return row[column] <= value;
            return true;
          }));
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        }
      };
      return builder;
    }
  };
}

test("workspace reads are organization-scoped and return related cycle data", async () => {
  const client = fakeClient();
  const layer = context.window.SupabaseDataLayer.create(client);
  const workspace = await layer.loadWorkspace("org-1");
  assert.equal(workspace.organizationId, "org-1");
  assert.equal(workspace.cycles.length, 1);
  assert.equal(workspace.dailyLogs.length, 1);
  assert.equal(workspace.membership.role, "owner");
  assert.equal(workspace.partners.length, 1);
  assert.equal(workspace.suppliers.length, 1);
  assert.equal(workspace.customers.length, 1);
  assert.equal(workspace.warehouses.length, 1);
  assert.equal(workspace.inventoryItems.length, 1);
  assert.equal(workspace.stockMovements.length, 1);
  assert.ok(client.calls.filter(call => call.table !== "organization_members")
    .every(call => call.filters.some(([op, column, value]) => op === "eq" && column === "organization_id" && value === "org-1")));
});

test("workspace refuses an organization without an active membership", async () => {
  const client = fakeClient({ membership: null });
  const layer = context.window.SupabaseDataLayer.create(client);
  await assert.rejects(() => layer.loadWorkspace("org-2"), /No active membership/);
});

test("journal register attaches lines and keeps organization scope", async () => {
  const client = fakeClient();
  const layer = context.window.SupabaseDataLayer.create(client);
  const entries = await layer.listJournalEntries("org-1", { status: "posted", limit: 20 });
  assert.equal(entries.length, 1);
  assert.equal(entries[0].lines.length, 1);
  assert.ok(client.calls.find(call => call.table === "journal_lines")
    .filters.some(([op, column, value]) => op === "eq" && column === "organization_id" && value === "org-1"));
});

test("readiness explicitly reports writes disabled", async () => {
  const layer = context.window.SupabaseDataLayer.create(fakeClient());
  const readiness = await layer.getReadiness("org-1");
  assert.equal(readiness.readOnly, true);
  assert.equal(readiness.writesEnabled, false);
  assert.equal(readiness.counts.partners, 1);
  assert.equal(readiness.counts.inventoryItems, 1);
});


test("operational roles do not request finance-only workspace tables", async () => {
  const client = fakeClient({ membership: {
    id: "membership-storekeeper", organization_id: "org-1", user_id: "user-1",
    display_name: "Storekeeper", role: "storekeeper", is_active: true
  }});
  const layer = context.window.SupabaseDataLayer.create(client);
  const workspace = await layer.loadWorkspace("org-1");
  assert.equal(workspace.isFinanceRole, false);
  assert.deepEqual(Array.from(workspace.accounts), []);
  assert.deepEqual(Array.from(workspace.periods), []);
  assert.deepEqual(Array.from(workspace.partners), []);
  assert.equal(client.calls.some(call => ["accounts","accounting_periods","partners"].includes(call.table)), false);
});

test("purchase invoice register attaches lines and enforces finance membership", async () => {
  const client = fakeClient();
  const layer = context.window.SupabaseDataLayer.create(client);
  const invoices = await layer.listPurchaseInvoices("org-1", { limit: 10, supplierId: "supplier-1" });
  assert.equal(invoices.length, 1);
  assert.equal(invoices[0].lines.length, 1);
  assert.ok(client.calls.find(call => call.table === "purchase_invoices")
    .filters.some(([op, column, value]) => op === "eq" && column === "organization_id" && value === "org-1"));
  const operationalLayer = context.window.SupabaseDataLayer.create(fakeClient({ membership: {
    id: "membership-storekeeper", organization_id: "org-1", user_id: "user-1",
    display_name: "Storekeeper", role: "storekeeper", is_active: true
  }}));
  await assert.rejects(() => operationalLayer.listPurchaseInvoices("org-1"), /Finance role required/);
});
