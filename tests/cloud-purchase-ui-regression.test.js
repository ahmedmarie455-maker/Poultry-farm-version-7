const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("index.html", "utf8");
const viewStart = html.indexOf("Views.purchases = function()");
const viewEnd = html.indexOf("\nViews._openPurchaseModal = function", viewStart);
assert.notEqual(viewStart, -1, "Purchases view is missing");
assert.notEqual(viewEnd, -1, "Legacy purchase modal boundary is missing");
const purchasesView = html.slice(viewStart, viewEnd);
const cloudStart = html.indexOf("const CloudPurchasesUI = {");
const cloudEnd = html.indexOf("\nViews._loadCloudPurchases = async function", cloudStart);
assert.notEqual(cloudStart, -1, "Cloud purchases UI controller is missing");
assert.notEqual(cloudEnd, -1, "Cloud purchases UI controller boundary is missing");
const cloudUI = html.slice(cloudStart, cloudEnd);
const cloudCreateStart = html.indexOf("Views._saveCloudPurchase = async function()");
const cloudCreateEnd = html.indexOf("\n};", cloudCreateStart);
assert.notEqual(cloudCreateStart, -1, "Cloud purchase save handler is missing");
const cloudSave = html.slice(cloudCreateStart, cloudCreateEnd);

test("Staging purchases view renders cloud records instead of the local purchase ledger", () => {
  assert.match(purchasesView, /MAR3Y_BACKEND === "staging"\) return CloudPurchasesUI\.render\(\)/);
  assert.match(purchasesView, /DB\.purchases/);
  assert.match(cloudUI, /AuthService\.listCloudPurchaseInvoices/);
  assert.doesNotMatch(cloudUI, /DB\.purchases|TxService\.savePurchase|TxService\.deletePurchase/);
  assert.match(cloudUI, /بيانات سحابية فقط/);
});

test("cloud purchase screen loads tenant-scoped master data and supplier invoice lines", () => {
  assert.match(cloudUI, /AuthService\.loadCloudWorkspace/);
  assert.match(cloudUI, /AuthService\.listCloudPurchaseInvoices/);
  for (const field of ["suppliers", "inventoryItems", "warehouses", "partners", "cycles"]) {
    assert.match(cloudUI, new RegExp("ws\\." + field));
  }
  assert.ok(cloudUI.includes('querySelectorAll(".cloud-pur-line")'), "multi-line form should bind each purchase row");
  assert.match(cloudUI, /length>=100/);
  assert.ok(cloudSave.includes("lines};"), "payload should send the collected purchase lines");
});

test("cloud purchase posting requires finance role and mapped inventory items", () => {
  assert.match(cloudUI, /\["owner","admin","accountant"\]/);
  assert.match(cloudUI, /setCloudInventoryAccountMapping/);
  assert.match(cloudSave, /!item\.inventory_account_key/);
  assert.match(cloudSave, /createCloudPurchaseInvoice\(payload\)/);
  assert.match(html, /المعاملات المالية السحابية متاحة للاختبار على Staging فقط/);
});

test("cloud purchase retries keep the same idempotency key until the RPC confirms success", () => {
  assert.match(cloudUI, /idempotencyKey:\s*""/);
  assert.ok(cloudUI.includes("crypto.randomUUID"), "the form must create a UUID idempotency key");
  assert.match(cloudSave, /idempotency_key:CloudPurchasesUI\.idempotencyKey/);
  assert.match(cloudSave, /CloudPurchasesUI\.idempotencyKey=""/);
  assert.ok(cloudSave.includes("catch(error)"), "failed submit must be handled");\n  assert.ok(cloudSave.includes("button.disabled=false"), "failed submit must allow retry");
});

test("cloud purchase UI does not expose unsupported cash settlement, edit or delete actions", () => {
  assert.match(cloudUI, /لا يوجد حالياً سداد نقدي أو بنكي/);
  assert.doesNotMatch(cloudUI, /Views\._openPurchaseModal|Views\._deletePurchase|نقدي \(خزنة\)|تحويل بنكي/);
});
