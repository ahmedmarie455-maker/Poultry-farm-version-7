const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("index.html", "utf8");
const smoke = fs.readFileSync("tests/staging-browser-smoke.spec.cjs", "utf8");

test("cycle-linked purchase creation validates the target cycle is open and the invoice date is within its period", () => {
  const start = html.indexOf("savePurchase(data, db = window.DB)");
  const end = html.indexOf("deletePurchase(id, db = window.DB)", start);
  assert.ok(start >= 0 && end > start, "purchase save service must exist");
  const service = html.slice(start, end);
  assert.match(service, /if \(previousPurchase\) this\.assertCycleOpen\(previousPurchase\.cycleId, d\)/);
  assert.match(service, /if \(data\.cycleId\) \{\s*this\.assertCycleOpen\(data\.cycleId, d\);\s*this\.assertCycleDate\(data\.cycleId, purchaseDate, d\);\s*\}/);
});

test("purchase editing cannot bypass a closed cycle by changing or removing its cycle link", () => {
  const start = html.indexOf("savePurchase(data, db = window.DB)");
  const end = html.indexOf("deletePurchase(id, db = window.DB)", start);
  const service = html.slice(start, end);
  assert.ok(service.indexOf("if (previousPurchase) this.assertCycleOpen(previousPurchase.cycleId, d)") <
    service.indexOf("if (isEdit) this._removeLinkedEffects(d, id)"),
    "prior cycle must be locked before linked ledger effects are removed");
});

test("purchase deletion rejects closed-cycle invoices before changing stock or linked cash", () => {
  const start = html.indexOf("deletePurchase(id, db = window.DB)");
  const end = html.indexOf("/* -- SALES -- */", start);
  assert.ok(start >= 0 && end > start, "purchase delete service must exist");
  const service = html.slice(start, end);
  assert.ok(service.indexOf("this.assertCycleOpen(p.cycleId, d)") <
    service.indexOf("d.purchases = d.purchases.filter"),
    "cycle lock must be checked before invoice deletion");
  assert.ok(service.indexOf("this.assertCycleOpen(p.cycleId, d)") <
    service.indexOf("this._removeLinkedEffects(d, id)"),
    "cycle lock must be checked before stock and cash effects are removed");
});

test("Staging finance smoke executes the cycle-linked purchase lock scenario and requires 53 passing scenarios", () => {
  assert.match(html, /V7\.15: فواتير الشراء المرتبطة بالدورة تحترم فترة التشغيل وقفل الإغلاق/);
  assert.match(smoke, /x\.name\.includes\("فواتير الشراء المرتبطة بالدورة تحترم فترة التشغيل وقفل الإغلاق"\)/);
  assert.ok(smoke.includes('x.name.includes("فاتورة البيع المرتبطة بدورة ترفض تاريخاً خارج الفترة دون آثار مالية")'), "Staging smoke must require فاتورة البيع المرتبطة بدورة ترفض تاريخاً خارج الفترة دون آثار مالية");
  assert.ok(smoke.includes('x.name.includes("تعديل فاتورة البيع يتحقق من الدورة الجديدة قبل استبدال آثار التحصيل")'), "Staging smoke must require تعديل فاتورة البيع يتحقق من الدورة الجديدة قبل استبدال آثار التحصيل");
  assert.ok(smoke.includes('x.name.includes("تعديل فاتورة البيع لا يتجاوز قفل الدورة القديمة بتغيير رابط الدورة")'), "Staging smoke must require تعديل فاتورة البيع لا يتجاوز قفل الدورة القديمة بتغيير رابط الدورة");
  assert.ok(smoke.includes("expect(allocationQa).toHaveLength(53)"));
});


test("sales smoke requires all V7.16 cycle controls", () => {
  for (const name of [
    "فاتورة البيع المرتبطة بدورة ترفض تاريخاً خارج الفترة دون آثار مالية",
    "تعديل فاتورة البيع يتحقق من الدورة الجديدة قبل استبدال آثار التحصيل",
    "تعديل فاتورة البيع لا يتجاوز قفل الدورة القديمة بتغيير رابط الدورة"
  ]) assert.ok(smoke.includes('x.name.includes("' + name + '")'), "Missing browser QA selector: " + name);
  assert.ok(smoke.includes("expect(allocationQa).toHaveLength(53)"));
});


test("employee deletion protects linked daily-labor history atomically", () => {
  const serviceStart = html.indexOf("deleteEmployee(id, db = window.DB)");
  const serviceEnd = html.indexOf("/* -- MANUAL STOCK ADJUSTMENT -- */", serviceStart);
  assert.ok(serviceStart >= 0 && serviceEnd > serviceStart, "employee deletion service must exist inside TxService");
  const service = html.slice(serviceStart, serviceEnd);
  for (const marker of [
    'AuthService.assert("delete", "hr")',
    '(d.dailyLabor || []).filter',
    'labor.employeeId === id',
    'labor.workerId === id',
    'labor.employee_id === id',
    'لا يمكن حذف الموظف لوجود',
    'this.runAtomic('
  ]) assert.ok(service.includes(marker), "missing employee history safeguard: " + marker);

  const viewStart = html.indexOf("Views.hr = function()");
  const viewEnd = html.indexOf("Views._openDailyLaborModal = function", viewStart);
  const view = html.slice(viewStart, viewEnd);
  assert.match(view, /Views\._deleteEmp\('\$\{Utils\.esc\(e\.id\)\}'\)/);
  assert.doesNotMatch(view, /DB\.employees=DB\.employees\.filter/);
  const handler = html.slice(html.indexOf("Views._deleteEmp = function"), html.indexOf("Views._openDailyLaborModal = function"));
  assert.match(handler, /TxService\.deleteEmployee\(id\)/);
  assert.match(handler, /catch\s*\(e\)/);
});
