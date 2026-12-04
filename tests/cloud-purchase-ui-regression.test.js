const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("index.html", "utf8");
const purchasesStart = html.indexOf("Views.purchases = function()");
const purchasesEnd = html.indexOf("\n};", purchasesStart);
assert.ok(purchasesStart >= 0 && purchasesEnd > purchasesStart, "Purchases view boundaries must exist");
const purchasesView = html.slice(purchasesStart, purchasesEnd);
const cloudStart = html.indexOf("const CloudPurchasesUI = {");
const cloudEnd = html.indexOf("\nViews._loadCloudPurchases = async function", cloudStart);
assert.ok(cloudStart >= 0 && cloudEnd > cloudStart, "Cloud purchases controller boundaries must exist");
const cloudUI = html.slice(cloudStart, cloudEnd);
const modalStart = html.indexOf("Views._openCloudPurchaseModal = function()");
const saveStart = html.indexOf("Views._saveCloudPurchase = async function()");
const saveEnd = html.indexOf("\n};", saveStart);
assert.ok(modalStart >= 0 && saveStart > modalStart && saveEnd > saveStart, "Cloud purchase modal and save handlers must exist");
const cloudModal = html.slice(modalStart, saveStart);
const cloudSave = html.slice(saveStart, saveEnd);
const mappingStart = html.indexOf("Views._saveCloudItemMapping = async function");
const mappingEnd = html.indexOf("\n};", mappingStart);
assert.ok(mappingStart >= 0 && mappingEnd > mappingStart, "Cloud inventory mapping handler must exist");
const mappingSave = html.slice(mappingStart, mappingEnd);

test("Staging purchases view renders cloud records instead of the local purchase ledger", () => {
  assert.match(purchasesView, /MAR3Y_BACKEND === "staging"\) return CloudPurchasesUI\.render\(\)/);
  assert.match(purchasesView, /DB\.purchases/);
  assert.match(cloudUI, /AuthService\.listCloudPurchaseInvoices/);
  assert.doesNotMatch(cloudUI, /DB\.purchases|TxService\.savePurchase|TxService\.deletePurchase/);
  assert.match(cloudUI, /بيانات سحابية فقط/);
});

test("cloud purchase screen loads tenant-scoped master data and renders multi-line purchase entry", () => {
  assert.match(cloudUI, /AuthService\.loadCloudWorkspace/);
  assert.match(cloudUI, /AuthService\.listCloudPurchaseInvoices/);
  for (const field of ["suppliers", "inventoryItems", "warehouses", "partners", "cycles"]) {
    assert.match(cloudUI, new RegExp("ws\\." + field));
  }
  assert.match(cloudModal, /querySelectorAll\("\.cloud-pur-line"\)/);
  assert.match(cloudModal, /length>=100/);
  assert.match(cloudSave, /const lines=\[\]/);
  assert.match(cloudSave, /lines\}/);
});

test("cloud purchase posting is finance-only and requires mapped inventory accounts", () => {
  assert.match(cloudUI, /\["owner","admin","accountant"\]/);
  assert.match(mappingSave, /setCloudInventoryAccountMapping/);
  assert.match(cloudSave, /!item\.inventory_account_key/);
  assert.match(cloudSave, /createCloudPurchaseInvoice\(payload\)/);
  assert.match(html, /المعاملات المالية السحابية متاحة للاختبار على Staging فقط/);
});

test("cloud purchase retries retain one UUID idempotency key until confirmed success", () => {
  assert.match(cloudModal, /crypto\.randomUUID/);
  assert.match(cloudModal, /CloudPurchasesUI\.idempotencyKey=/);
  assert.match(cloudSave, /idempotency_key:CloudPurchasesUI\.idempotencyKey/);
  assert.match(cloudSave, /CloudPurchasesUI\.idempotencyKey=""/);
  assert.match(cloudSave, /catch\(error\)/);
  assert.match(cloudSave, /button\.disabled=false/);
});

test("cloud purchase UI does not expose unsupported cash settlement, edit or delete actions", () => {
  assert.match(cloudUI, /لا يوجد حالياً سداد نقدي أو بنكي/);
  assert.doesNotMatch(cloudUI, /Views\._openPurchaseModal|Views\._deletePurchase|نقدي \(خزنة\)|تحويل بنكي/);
});

test("inventory account mapping cannot be inserted or updated through direct authenticated table writes", () => {
  const migration = fs.readFileSync("supabase/migrations/20261204184700_restrict_inventory_item_mapping_column.sql", "utf8");
  assert.match(migration, /REVOKE INSERT, UPDATE ON TABLE public\.inventory_items FROM authenticated/);
  assert.match(migration, /GRANT INSERT \([\s\S]*?notes\s*\) ON TABLE public\.inventory_items TO authenticated/);
  assert.match(migration, /GRANT UPDATE \([\s\S]*?updated_at\s*\) ON TABLE public\.inventory_items TO authenticated/);
  assert.doesNotMatch(migration, /GRANT (?:INSERT|UPDATE) \([\s\S]*?inventory_account_key[\s\S]*?\) ON TABLE public\.inventory_items TO authenticated/);
});

test("Staging master data setup uses authenticated RLS inserts and role-scoped forms", () => {
  assert.match(html, /async createCloudMasterRecord\(kind, values\)/);
  assert.match(html, /MAR3Y_BACKEND !== "staging"/);
  assert.match(html, /supabaseClient\.from\(spec\.table\)\.insert\(record\)/);
  assert.match(html, /financeRoles = \["owner","admin","accountant"\]/);
  assert.match(html, /operationsRoles = \["owner","admin","farm_manager","storekeeper"\]/);
  assert.match(html, /Views\._openCloudMasterModal/);
  assert.match(html, /Views\._saveCloudMaster/);
  assert.match(html, /لا يتم إنشاء أي بيانات افتراضية/);
});
