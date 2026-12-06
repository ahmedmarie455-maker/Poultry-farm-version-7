const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("js/supabase-transaction-layer.js", "utf8");
const context = { window: {} };
vm.runInNewContext(source, context, { filename: "supabase-transaction-layer.js" });

const validRequest = () => ({
  organization_id: "b8c19528-20ac-4366-91f5-ae1ce565ee5c",
  idempotency_key: "99000000-0000-4000-8000-000000000099",
  invoice_number: "PUR-001",
  invoice_date: "2026-12-04",
  supplier_id: "90000000-0000-4000-8000-000000000001",
  cycle_id: null,
  partner_id: "90000000-0000-4000-8000-000000000004",
  partner_capital_amount: 100,
  notes: "Feed purchase",
  lines: [{
    item_id: "90000000-0000-4000-8000-000000000003",
    warehouse_id: "90000000-0000-4000-8000-000000000002",
    quantity: 12.5,
    unit_cost: 20.125
  }]
});

function fakeClient(options = {}) {
  const calls = [];
  return {
    calls,
    auth: {
      getUser: async () => ({
        data: { user: options.user === null ? null : { id: "user-1" } },
        error: options.authError || null
      })
    },
    rpc: async (name, args) => {
      calls.push({ name, args });
      if (options.rpcError) return { data: null, error: options.rpcError };
      if (name === "set_inventory_item_account_mapping") {
        return { data: args.p_inventory_account_key, error: null };
      }
      return {
        data: {
          purchase_invoice_id: "80000000-0000-4000-8000-000000000001",
          journal_entry_id: "80000000-0000-4000-8000-000000000002",
          idempotent_replay: false
        },
        error: null
      };
    }
  };
}

test("purchase command normalizes a stable payload and calls only the atomic RPC", async () => {
  const client = fakeClient();
  const layer = context.window.SupabaseTransactionLayer.create(client);
  const result = await layer.createPurchaseInvoice(validRequest());
  assert.equal(result.idempotent_replay, false);
  assert.equal(client.calls.length, 1);
  assert.equal(client.calls[0].name, "create_purchase_invoice");
  assert.equal(client.calls[0].args.p_request.idempotency_key, validRequest().idempotency_key);
  assert.equal(client.calls[0].args.p_request.lines[0].quantity, "12.5");
  assert.equal(client.calls[0].args.p_request.lines[0].unit_cost, "20.125");
  assert.equal(client.calls[0].args.p_request.partner_capital_amount, "100");
});

test("purchase command rejects missing stable idempotency key before network call", async () => {
  const client = fakeClient();
  const layer = context.window.SupabaseTransactionLayer.create(client);
  const request = validRequest();
  request.idempotency_key = "";
  await assert.rejects(() => layer.createPurchaseInvoice(request), /idempotency_key must be a valid UUID/);
  assert.equal(client.calls.length, 0);
});

test("purchase command rejects invalid lines and excessive decimal precision", async () => {
  const client = fakeClient();
  const layer = context.window.SupabaseTransactionLayer.create(client);
  const badQuantity = validRequest();
  badQuantity.lines[0].quantity = 1.0001;
  await assert.rejects(() => layer.createPurchaseInvoice(badQuantity), /at most 3 decimal places/);
  const badAccount = validRequest();
  badAccount.lines[0].unit_cost = -1;
  await assert.rejects(() => layer.createPurchaseInvoice(badAccount), /unit_cost must be a valid number/);
  assert.equal(client.calls.length, 0);
});

test("purchase command requires an authenticated user and propagates backend errors", async () => {
  const signedOut = context.window.SupabaseTransactionLayer.create(fakeClient({ user: null }));
  await assert.rejects(() => signedOut.createPurchaseInvoice(validRequest()), /Authentication required/);
  const failing = context.window.SupabaseTransactionLayer.create(fakeClient({ rpcError: new Error("permission denied") }));
  await assert.rejects(() => failing.createPurchaseInvoice(validRequest()), /permission denied/);
});

test("purchase command rejects malformed RPC responses", async () => {
  const client = fakeClient();
  client.rpc = async () => ({ data: { status: "posted" }, error: null });
  const layer = context.window.SupabaseTransactionLayer.create(client);
  await assert.rejects(() => layer.createPurchaseInvoice(validRequest()), /unexpected response/);
});


test("inventory account mapping command uses a restricted finance RPC", async () => {
  const client = fakeClient();
  const layer = context.window.SupabaseTransactionLayer.create(client);
  const result = await layer.setInventoryAccountMapping({
    organization_id: validRequest().organization_id,
    item_id: validRequest().lines[0].item_id,
    inventory_account_key: "feed_inventory"
  });
  assert.equal(result, "feed_inventory");
  assert.equal(client.calls[0].name, "set_inventory_item_account_mapping");
  assert.equal(JSON.stringify(client.calls[0].args), JSON.stringify({
    p_organization_id: validRequest().organization_id,
    p_item_id: validRequest().lines[0].item_id,
    p_inventory_account_key: "feed_inventory"
  }));
});

test("inventory account mapping rejects non-inventory accounts before network call", async () => {
  const client = fakeClient();
  const layer = context.window.SupabaseTransactionLayer.create(client);
  await assert.rejects(() => layer.setInventoryAccountMapping({
    organization_id: validRequest().organization_id,
    item_id: validRequest().lines[0].item_id,
    inventory_account_key: "partner_capital"
  }), /Unsupported inventory account mapping/);
  assert.equal(client.calls.length, 0);
});
