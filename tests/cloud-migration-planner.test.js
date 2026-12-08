const test = require("node:test");
const assert = require("node:assert/strict");
const Planner = require("../js/cloud-migration-planner.js");

function validDb() {
  return {
    schemaVersion: 7,
    users: [{ id: "USR-1", username: "admin", password: "must-not-export" }],
    settings: { managerPin: "1234" },
    partners: [{ id: "PRT-1", name: "Partner" }],
    suppliers: [{ id: "SUP-1", name: "Supplier" }],
    customers: [{ id: "CUS-1", name: "Customer" }],
    warehouses: [{ id: "WH-1", name: "Main" }],
    items: [{ id: "ITM-1", name: "Feed" }],
    cycles: [{ id: "CYC-1", name: "Cycle" }],
    purchases: [{
      id: "PUR-1", invNo: "PUR-1001", date: "2026-12-01",
      supplierId: "SUP-1", cycleId: "CYC-1", warehouseId: "WH-1",
      items: [{ itemId: "ITM-1", warehouseId: "WH-1", qty: 10, unitPrice: 25 }]
    }],
    sales: [{ id: "SAL-1", invNo: "SAL-2001", date: "2026-12-02", customerId: "CUS-1", cycleId: "CYC-1", birdsCount: 5, totalWeightKg: 12 }],
    expenses: [{ id: "EXP-1", date: "2026-12-02", amount: 100, cycleId: "CYC-1", partnerId: "PRT-1" }],
    revenues: [{ id: "REV-1", date: "2026-12-02", amount: 50, cycleId: "CYC-1" }],
    partnerTx: [{ id: "PTX-1", date: "2026-12-02", amount: 20, partnerId: "PRT-1" }],
    partnerLoans: [{ id: "PLN-1", date: "2026-12-02", amount: 10, partnerId: "PRT-1" }],
    stockTransfers: [],
    stockTx: [{ id: "STX-1", date: "2026-12-01", itemId: "ITM-1", warehouseId: "WH-1", qty: 10, direction: "in" }],
    treasuries: [{ id: "TR-1", name: "Cash" }],
    treasuryTx: [],
    banks: [],
    bankTx: [],
    partyPayments: [{ id: "PPY-1", date: "2026-12-02", amount: 5, partyType: "supplier", partyId: "SUP-1" }],
    dailyLabor: []
  };
}

test("valid legacy data returns a read-only preview without exposing records", () => {
  const report = Planner.preview(validDb());
  assert.equal(report.validLocalData, true);
  assert.equal(report.syncReady, false);
  assert.equal(report.writesEnabled, false);
  assert.equal(report.counts.purchases, 1);
  assert.equal(report.totalRecords, 15);
  assert.ok(report.warnings.some(issue => issue.code === "cloud_schema_pending" && issue.path === "purchases"));
  assert.deepEqual(report.excludedCollections.includes("users"), true);
  assert.equal(Object.prototype.hasOwnProperty.call(report, "records"), false);
  assert.equal(JSON.stringify(report).includes("must-not-export"), false);
  assert.equal(JSON.stringify(report).includes("1234"), false);
});

test("broken foreign references and duplicate identifiers are reported", () => {
  const db = validDb();
  db.purchases[0].supplierId = "SUP-MISSING";
  db.purchases[0].items[0].itemId = "ITM-MISSING";
  db.partners.push({ id: "PRT-1", name: "Duplicate" });
  const report = Planner.preview(db);
  assert.equal(report.validLocalData, false);
  assert.ok(report.errors.some(issue => issue.code === "broken_reference" && issue.path.endsWith(".supplierId")));
  assert.ok(report.errors.some(issue => issue.code === "broken_reference" && issue.path.endsWith(".itemId")));
  assert.ok(report.errors.some(issue => issue.code === "duplicate_id"));
});

test("invalid dates, financial amounts, and stock movements are rejected", () => {
  const db = validDb();
  db.expenses[0].date = "2026-02-30";
  db.expenses[0].amount = -10;
  db.stockTx[0].qty = 0;
  db.stockTx[0].direction = "sideways";
  db.purchases[0].total = 250;
  db.purchases[0].paid = 200;
  db.purchases[0].remaining = 10;
  db.treasuryTx.push({ id: "TTX-1", date: "2026-12-02", amount: 25, treasuryId: "TR-MISSING" });
  db.stockTransfers.push({ id: "TRF-1", date: "2026-12-02", itemId: "ITM-1", fromWarehouseId: "WH-1", toWarehouseId: "WH-1", qty: 1 });
  const report = Planner.preview(db);
  assert.ok(report.errors.some(issue => issue.code === "invalid_date"));
  assert.ok(report.errors.some(issue => issue.code === "invalid_amount"));
  assert.ok(report.errors.some(issue => issue.code === "invalid_stock_quantity"));
  assert.ok(report.errors.some(issue => issue.code === "invalid_stock_direction"));
  assert.ok(report.errors.some(issue => issue.code === "purchase_balance_mismatch"));
  assert.ok(report.errors.some(issue => issue.code === "broken_reference" && issue.path.endsWith(".treasuryId")));
  assert.ok(report.errors.some(issue => issue.code === "same_transfer_warehouse"));
});

test("preview does not mutate local data and ignores non-whitelisted app data", () => {
  const db = validDb();
  const before = JSON.stringify(db);
  const report = Planner.preview(db);
  assert.equal(JSON.stringify(db), before);
  assert.ok(report.excludedCollections.includes("settings"));
  assert.ok(report.excludedCollections.includes("auditLogs"));
  assert.equal(Object.keys(report.counts).includes("users"), false);
});
