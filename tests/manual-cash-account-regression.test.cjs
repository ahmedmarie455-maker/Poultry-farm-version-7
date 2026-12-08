const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("index.html", "utf8");
const smokeText = fs.readFileSync("tests/staging-browser-smoke.spec.cjs", "utf8");

test("manual cash and bank movements are delegated to the atomic transaction service", () => {
  const start = html.indexOf("Views._saveCashTx = function(kind)");
  const end = html.indexOf("\n};", start);
  assert.notEqual(start, -1, "manual cash/bank UI handler must exist");
  assert.notEqual(end, -1, "manual cash/bank UI handler must be closed");
  const handler = html.slice(start, end);
  assert.match(handler, /TxService\.saveCashAccountTx\(kind,/);
  assert.doesNotMatch(handler, /DB\.(?:treasuryTx|bankTx)\.unshift/);
  assert.doesNotMatch(handler, /StorageEngine\.save\(DB\)/);
});

test("atomic cash/bank transaction service validates dates, directions, positive amounts and account ownership", () => {
  const start = html.indexOf("saveCashAccountTx(kind, data, db = window.DB)");
  assert.notEqual(start, -1, "atomic cash/bank service must exist");
  const end = html.indexOf("\n  _postCashEffect(", start);
  assert.notEqual(end, -1, "atomic cash/bank service must end before cash-effect helper");
  const service = html.slice(start, end);
  for (const marker of [
    'this.runAtomic(',
    'this.assertTransactionDate(data.date, "تاريخ الحركة")',
    'type !== "وارد" && type !== "صادر"',
    'amount <= 0',
    'accounts.some(account => account.id === accountId)',
    'd.treasuryTx : d.bankTx'
  ]) assert.ok(service.includes(marker), "missing cash/bank safeguard: " + marker);
});

test("manual cash/bank QA scenario is executed before the in-app QA suite returns", () => {
  const wrapper = html.indexOf("const _mar3yCompleteRunAll");
  const scenario = html.indexOf("V7.6 QA: الحركات اليدوية للخزنة والبنك تتحقق من التاريخ والحساب وتحفظ ذرياً", wrapper);
  const returned = html.indexOf("return results;", wrapper);
  assert.ok(wrapper >= 0 && scenario > wrapper && returned > scenario, "cash/bank QA scenario must run before the QA suite returns");
});

test("party creation UI delegates to the atomic transaction service", () => {
  const start = html.indexOf("Views._saveParty = function(kind)");
  const end = html.indexOf("\n};", start);
  assert.notEqual(start, -1, "party creation UI handler must exist");
  assert.notEqual(end, -1, "party creation UI handler must be closed");
  const handler = html.slice(start, end);
  assert.match(handler, /TxService\.saveParty\(kind,/);
  assert.doesNotMatch(handler, /list\.push\(/);
  assert.doesNotMatch(handler, /StorageEngine\.save\(DB\)/);
});

test("party creation service validates and atomically stores opening balances", () => {
  const start = html.indexOf("saveParty(kind, data, db = window.DB)");
  const end = html.indexOf("/* -- PARTY PAYMENTS", start);
  assert.ok(start >= 0 && end > start, "atomic party creation service must exist");
  const service = html.slice(start, end);
  for (const marker of [
    'this.runAtomic(',
    'if (!name)',
    'if (!Number.isFinite(openingBalance))',
    'openingBalance: Utils.round(openingBalance, 2)',
    'd[collection].push(rec)'
  ]) assert.ok(service.includes(marker), "missing opening-balance safeguard: " + marker);
});

test("party opening-balance QA scenario executes before the in-app QA suite returns", () => {
  const wrapper = html.indexOf("const _mar3yCompleteRunAll");
  const scenario = html.indexOf("V7.7 QA: إضافة عميل ومورد تحفظ الأرصدة الافتتاحية الموجبة والسالبة ذرياً", wrapper);
  const returned = html.indexOf("return results;", wrapper);
  assert.ok(wrapper >= 0 && scenario > wrapper && returned > scenario, "party opening-balance QA scenario must run before QA suite return");
});

test("party payment form discloses account-level posting and missing invoice allocation/edit controls", () => {
  const start = html.indexOf("Views._openPartyPayModal = function(kind, partyId)");
  const end = html.indexOf("Views._savePartyPay =", start);
  assert.ok(start >= 0 && end > start, "party payment form must exist");
  const modal = html.slice(start, end);
  assert.match(modal, /لا تُخصَّص لفاتورة بعينها/);
  assert.match(modal, /لا تتوفر حالياً شاشة لتعديل الدفعة أو إلغائها بعد الحفظ/);
  assert.match(modal, /ملاحظات \/ رقم الفاتورة المرجعي/);
});


test("financial statements display refundable deposits as assets and partner loans as liabilities", () => {
  const start = html.indexOf("Views.accounts = function()");
  const end = html.indexOf("/* === VIEW 17", start);
  assert.ok(start >= 0 && end > start, "financial statement view must exist");
  const statement = html.slice(start, end);
  assert.match(statement, /تأمينات مستردة قابلة للاسترداد \(أصل\)/);
  assert.match(statement, /bs\.refundableDepositsAsset/);
  assert.match(statement, /قروض الشركاء المستحقة/);
  assert.match(statement, /bs\.partnerLoansLiability/);
  assert.doesNotMatch(statement, /تأمينات مستردة للشركاء/);
});


test("active V7.1 finance renderer classifies deposits as assets and does not call them liabilities", () => {
  const start = html.lastIndexOf("Views.accounts=function(){");
  assert.ok(start >= 0, "active V7.1 finance renderer must exist");
  const active = html.slice(start);
  assert.match(active, /تأمينات مستردة ممولة من الشركاء/);
  assert.match(active, /bs\.refundableDepositsAsset/);
  assert.match(active, /bs\.partnerLoansLiability/);
  assert.match(active, /V71\.stat\("دفعات مقدمة من العملاء",Utils\.fmtMoney\(bs\.customerAdvances\+bs\.unassignedCustomerAdvances\)/);
  assert.doesNotMatch(active, /V71\.stat\("تأمينات الشركاء"/);
});

test("inventory export reports each warehouse's own MWAC balance and value", () => {
  const start = html.indexOf('if (repId === "inventory")');
  const end = html.indexOf('if (repId === "expenses")', start);
  assert.ok(start >= 0 && end > start, "inventory report builder must exist");
  const report = html.slice(start, end);
  assert.match(report, /DB\.items\.flatMap/);
  assert.match(report, /InventoryEngine\.getWarehouseBalances\(i\.id, DB\)/);
  assert.match(report, /w\.warehouseId/);
  assert.match(report, /w\.qty/);
  assert.match(report, /w\.avgCost/);
  assert.match(report, /w\.totalValue/);
});



test("finance money services round to cents and edited partner-loan repayments exclude the old row", () => {
  for (const method of ["savePartnerTx(data, db = window.DB)", "saveExpense(data, db = window.DB)", "saveRevenue(data, db = window.DB)", "savePartnerLoan(data, db = window.DB)"]) {
    const start = html.indexOf(method);
    assert.ok(start >= 0, "missing money service: " + method);
    const end = html.indexOf("\n  },", start);
    assert.ok(end > start, "money service body not found: " + method);
    const service = html.slice(start, end);
    assert.match(service, /Utils\.round\(Math\.max\(0, Utils\.num\(data\.amount, 0\)\), 2\)/);
  }
  const loanStart = html.indexOf("savePartnerLoan(data, db = window.DB)");
  const loanEnd = html.indexOf("deletePartnerLoan(id, db = window.DB)", loanStart);
  const loanService = html.slice(loanStart, loanEnd);
  assert.match(loanService, /loan\.id !== id/);
  assert.match(loanService, /amount > currentOutstanding \+ 0\.001/);
  assert.match(html, /V7\.14: الحركات المالية تقرّب للقرش وتعديل سداد قرض الشريك يحسب الرصيد دون ازدواج/);
  assert.match(smokeText, /x\.name\.includes\("الحركات المالية تقرّب للقرش وتعديل سداد قرض الشريك يحسب الرصيد دون ازدواج"\)/);
  assert.ok(smokeText.includes("expect(allocationQa).toHaveLength(53)"));
});

test("MWAC receipts offset prior negative quantity before valuing the remaining on-hand stock", () => {
  const start = html.indexOf("recalculateMWAC(db = window.DB, commit = false)");
  const end = html.indexOf("assertNoNewNegativeStock(db, previousState)", start);
  assert.ok(start >= 0 && end > start, "chronological MWAC engine must exist");
  const engine = html.slice(start, end);
  assert.match(engine, /recoveredNegativeQty = Math\.min\(ev\.qty, Math\.max\(0, -priorQty\)\)/);
  assert.match(engine, /remainingReceiptQty = Math\.max\(0, ev\.qty - recoveredNegativeQty\)/);
  assert.match(engine, /remainingReceiptQty \* cost/);
  assert.match(html, /V7\.13: توريد المخزون يصحح الرصيد السالب التاريخي دون تضخيم MWAC/);
  assert.match(smokeText, /x\.name\.includes\("توريد المخزون يصحح الرصيد السالب التاريخي دون تضخيم MWAC"\)/);
  assert.ok(smokeText.includes("expect(allocationQa).toHaveLength(53)"));
});

test("exported management P&L declares that it is not a final accrual statement", () => {
  const start = html.indexOf('if (repId === "pnl")');
  const end = html.indexOf('if (repId === "partners")', start);
  assert.ok(start >= 0 && end > start, "P&L export builder must exist");
  const report = html.slice(start, end);
  assert.match(report, /طبيعة التقرير/);
  assert.match(report, /تقدير إداري تشغيلي/);
  assert.match(report, /ليس قائمة استحقاق نهائية/);
});


test("party opening balance form explains positive and negative balance signs", () => {
  const start = html.indexOf("Views._openPartyModal = function(kind)");
  const end = html.indexOf("Views._saveParty = function(kind)", start);
  assert.ok(start >= 0 && end > start, "party opening balance form must exist");
  const form = html.slice(start, end);
  assert.match(form, /الرصيد الموجب: العميل مدين للشركة \/ الشركة مدينة للمورد/);
  assert.match(form, /الرصيد السالب: دفعة مقدمة من العميل أو دفعة مقدمة للمورد/);
});

test("party statement discloses that later payments are not allocated to individual invoices", () => {
  const start = html.indexOf("Views._openPartyStatement = function(kind, partyId)");
  const end = html.indexOf("/* === VIEW 9", start);
  assert.ok(start >= 0 && end > start, "party statement view must exist");
  const statement = html.slice(start, end);
  assert.match(statement, /كشف حساب إجمالي للطرف/);
  assert.match(statement, /لا يتم توزيعها على فواتير محددة/);
});

test("refundable deposit partner form explains direct and company-cash settlement paths", () => {
  const start = html.indexOf("Views._openPartnerTxModal = function()");
  const end = html.indexOf("Views._savePartnerTx = function()", start);
  assert.ok(start >= 0 && end > start, "partner transaction form must exist");
  const modal = html.slice(start, end);
  assert.match(modal, /id="f-ptx-deposit-hint"/);
  assert.match(modal, /لو الشريك دفع للمالك مباشرةً اختر «مباشر»/);
  assert.match(modal, /سجّل حركة صادرة منفصلة/);
  assert.match(modal, /syncDepositHint/);
});

test("refundable deposit QA covers direct, treasury and bank paths before the in-app QA suite returns", () => {
  const wrapper = html.indexOf("const _mar3yCompleteRunAll");
  const scenario = html.indexOf("V7.8 QA: التأمين المسترد يعالج مسار الدفع المباشر والخزنة والبنك دون ازدواج", wrapper);
  const returned = html.indexOf("return results;", wrapper);
  assert.ok(wrapper >= 0 && scenario > wrapper && returned > scenario, "refundable deposit QA must run before the QA suite returns");
  const testBlock = html.slice(scenario, returned);
  for (const marker of [
    'accountMethod:"مباشر"',
    'accountMethod:"نقدي (خزنة)"',
    'accountMethod:"تحويل بنكي / محفظة"',
    'saveCashAccountTx("treasury"',
    'saveCashAccountTx("bank"',
    'near(bs.variance,0'
  ]) assert.ok(testBlock.includes(marker), "missing refundable deposit QA path: " + marker);
});

test("Staging browser smoke selects refundable deposit routing QA and updates its expected scenario count", () => {
  assert.match(smokeText, /x\.name\.includes\("التأمين المسترد يعالج مسار الدفع المباشر والخزنة والبنك دون ازدواج"\)/);
  assert.ok(smokeText.includes("expect(allocationQa).toHaveLength(53)"));
});

test("refundable deposits are cash inflows; only withdrawals and capital returns are cash outflows", () => {
  const start = html.indexOf("savePartnerTx(data, db = window.DB)");
  const end = html.indexOf("deletePartnerTx(id, db = window.DB)", start);
  assert.ok(start >= 0 && end > start, "partner transaction service must exist");
  const service = html.slice(start, end);
  assert.match(service, /const isOut = rec\.type\.includes\("سحب"\) \|\| rec\.type === "رد رأس مال"/);
  assert.doesNotMatch(service, /rec\.type\.includes\("رد"\)\s*;/);
  assert.match(service, /direction: isOut \? "out" : "in"/);
});

test("financial edit services reject missing target IDs instead of creating new records", () => {
  const cases = [
    ["savePurchase(data, db = window.DB)", "فاتورة الشراء المطلوب تعديلها غير موجودة."],
    ["saveSale(data, db = window.DB)", "فاتورة البيع المطلوب تعديلها غير موجودة."],
    ["saveExpense(data, db = window.DB)", "المصروف المطلوب تعديله غير موجود."],
    ["saveRevenue(data, db = window.DB)", "الإيراد المطلوب تعديله غير موجود."],
    ["saveDailyLabor(data, db = window.DB)", "حركة العمالة المطلوب تعديلها غير موجودة."],
    ["savePartnerTx(data, db = window.DB)", "حركة الشريك المطلوب تعديلها غير موجودة."],
    ["savePartnerLoan(data, db = window.DB)", "حركة القرض المطلوب تعديلها غير موجودة."]
  ];
  for (const [startMarker, errorMessage] of cases) {
    const start = html.indexOf(startMarker);
    const end = html.indexOf("\n  },", start);
    assert.ok(start >= 0 && end > start, "missing transaction service: " + startMarker);
    assert.ok(html.slice(start, end).includes(errorMessage), "missing missing-target guard in " + startMarker);
  }
  const deleteCases = [
    ["deletePurchase(id, db = window.DB)", /if \(!p\) throw new Error\("الفاتورة غير موجودة"\)/],
    ["deleteSale(id, db = window.DB)", /if \(!sale\) throw new Error\("فاتورة البيع غير موجودة"\)/],
    ["deleteExpense(id, db = window.DB)", /if \(!exp\) throw new Error\("المصروف غير موجود"\)/],
    ["deleteRevenue(id, db = window.DB)", /if \(!revenue\) throw new Error\("الإيراد غير موجود"\)/],
    ["deleteDailyLabor(id, db = window.DB)", /if \(!labor\) throw new Error\("حركة العمالة غير موجودة"\)/],
    ["deletePartnerTx(id, db = window.DB)", /if \(!\(d\.partnerTx \|\| \[\]\)\.some\(x => x\.id === id\)\) throw new Error\("حركة الشريك غير موجودة"\)/],
    ["deletePartnerLoan(id, db = window.DB)", /if \(!loan\) throw new Error\("حركة القرض غير موجودة"\)/]
  ];
  for (const [startMarker, guard] of deleteCases) {
    const start = html.indexOf(startMarker);
    const end = html.indexOf("\n  },", start);
    assert.ok(start >= 0 && end > start, "missing deletion service: " + startMarker);
    assert.match(html.slice(start, end), guard);
  }
});

test("missing-ID edit/delete QA scenario runs before the in-app QA suite returns", () => {
  const wrapper = html.indexOf("const _mar3yCompleteRunAll");
  const scenario = html.indexOf("V7.9 QA: التعديل بمعرف غير موجود لا ينشئ سجلاً جديداً ولا يترك أثراً جانبياً", wrapper);
  const returned = html.indexOf("return results;", wrapper);
  assert.ok(wrapper >= 0 && scenario > wrapper && returned > scenario);
});

test("purchase invoice UI renders and saves multiple item and warehouse lines", () => {
  const helperStart = html.indexOf("Views._purchaseLineHtml = function(line = {})");
  const modalStart = html.indexOf("Views._openPurchaseModal = function(purId = null)");
  const saveStart = html.indexOf("Views._savePurchase = function(purId)");
  const helperEnd = html.indexOf("Views._openPurchaseModal =", helperStart);
  const saveEnd = html.indexOf("Views._deletePurchase =", saveStart);
  assert.ok(helperStart >= 0 && helperEnd > helperStart && modalStart > helperStart && saveStart > modalStart && saveEnd > saveStart);
  const helper = html.slice(helperStart, helperEnd);
  const modal = html.slice(modalStart, saveStart);
  const saver = html.slice(saveStart, saveEnd);
  assert.match(helper, /data-pur-item/);
  assert.match(helper, /data-pur-warehouse/);
  assert.match(modal, /id="f-pur-items"/);
  assert.match(modal, /Views\._addPurchaseLine\(\)/);
  assert.match(modal, /this\._purchaseLineHtml\(line\)/);
  assert.match(saver, /querySelectorAll\("#f-pur-items \.purchase-line"\)/);
  assert.match(saver, /items,/);
});

test("multi-line purchase QA checks item-level stock, MWAC, payment-method replacement and deletion", () => {
  assert.match(html, /V7\.10 QA: فاتورة شراء متعددة البنود وتعديلها يبدلان المخزون وحركة السداد دون ازدواج/);
  const qaStart = html.indexOf("/* V7.10 QA: multi-line purchase editor and invoice lifecycle.");
  const qaEnd = html.indexOf("</script>", qaStart);
  const scenario = html.slice(qaStart, qaEnd);
  for (const marker of [
    'items: [',
    'itemId: "QA-MULTI-A"',
    'itemId: "QA-MULTI-B"',
    'paymentMethod: "نقدي (خزنة)"',
    'paymentMethod: "تحويل بنكي / محفظة"',
    'TxService.deletePurchase(first.id, db)'
  ]) assert.ok(scenario.includes(marker), "missing multi-line purchase QA marker: " + marker);
});


test("Balance Sheet QA verifies refundable deposit asset and partner loan liability display", () => {
  assert.match(html, /V7\.11: المركز المالي يعرض التأمين المسترد كأصل وقروض الشركاء كالتزام/);
  assert.match(smokeText, /x\.name\.includes\("المركز المالي يعرض التأمين المسترد كأصل وقروض الشركاء كالتزام"\)/);
});


test("Staging browser smoke selects warehouse and negative-stock recovery QA", () => {
  assert.match(smokeText, /x\.name\.includes\("تقرير المخزون يطابق MWAC لكل مخزن وتقرير الربح يوضح طبيعته الإدارية"\)/);
  assert.ok(smokeText.includes("expect(allocationQa).toHaveLength(53)"));
});

test("Staging browser smoke selects multi-line purchase QA and expects 51 finance scenarios", () => {
  assert.match(smokeText, /x\.name\.includes\("فاتورة شراء متعددة البنود وتعديلها يبدلان المخزون وحركة السداد دون ازدواج"\)/);
  assert.ok(smokeText.includes("expect(allocationQa).toHaveLength(53)"));
});


test("direct partner payment method is outgoing-only and cannot be used to post sales or other revenue receipts", () => {
  const helperStart = html.indexOf("_postCashEffect(db, {");
  const helperEnd = html.indexOf("_removeLinkedEffects(db, refId)", helperStart);
  assert.ok(helperStart >= 0 && helperEnd > helperStart, "shared cash-effect helper must exist");
  const helper = html.slice(helperStart, helperEnd);
  assert.match(helper, /direction !== "in" && direction !== "out"/);
  assert.match(helper, /\(method === "دفع مباشر من شريك" \|\| method === "شريك"\) && direction !== "out"/);

  const saleStart = html.indexOf("saveSale(data, db = window.DB)");
  const saleEnd = html.indexOf("deleteSale(id, db = window.DB)", saleStart);
  assert.ok(saleStart >= 0 && saleEnd > saleStart, "sales transaction service must exist");
  assert.match(html.slice(saleStart, saleEnd), /paymentMethod === "دفع مباشر من شريك" \|\| paymentMethod === "شريك"/);

  const revenueStart = html.indexOf("saveRevenue(data, db = window.DB)");
  const revenueEnd = html.indexOf("deleteRevenue(id, db = window.DB)", revenueStart);
  assert.ok(revenueStart >= 0 && revenueEnd > revenueStart, "other-revenue transaction service must exist");
  assert.match(html.slice(revenueStart, revenueEnd), /paymentMethod === "دفع مباشر من شريك" \|\| paymentMethod === "شريك"/);

  assert.match(html, /V7\.17 QA: direct partner funding is valid only for company outflows/);
  assert.ok(smokeText.includes('x.name.includes("V7.17: الدفع المباشر من الشريك يقتصر على المدفوعات الصادرة ولا يسجل تحصيلاً كزيادة رأس مال")'));
  assert.ok(smokeText.includes("expect(allocationQa).toHaveLength(53)"));
});


test("linked transaction deletion screens display service errors without hiding a rejected reversal", () => {
  const cases = [
    ["Views._deleteDailyLog = function", "TxService.deleteDailyLog(", "تعذر حذف اليومية"],
    ["Views._deletePurchase = function", "TxService.deletePurchase(", "تعذر حذف فاتورة الشراء"],
    ["Views._deleteSale = function", "TxService.deleteSale(", "تعذر حذف فاتورة البيع"],
    ["Views._deletePartnerTx = function", "TxService.deletePartnerTx(", "تعذر حذف حركة الشريك"],
    ["Views._deleteExpense = function", "TxService.deleteExpense(", "تعذر حذف المصروف"],
    ["Views._deleteRevenue = function", "TxService.deleteRevenue(", "تعذر حذف الإيراد"]
  ];
  for (const [marker, serviceCall, fallback] of cases) {
    const start = html.indexOf(marker);
    const end = html.indexOf("\n};", start);
    assert.ok(start >= 0 && end > start, "missing deletion UI handler: " + marker);
    const handler = html.slice(start, end);
    assert.ok(handler.includes(serviceCall), "handler must call the transaction service: " + marker);
    assert.match(handler, /try\s*\{/);
    assert.match(handler, /catch\s*\(e\)\s*\{/);
    assert.ok(handler.includes('UI.toast(e.message || "' + fallback + '", "danger")'),
      "service failure must be shown to the user: " + marker);
  }
});


test("inventory item deletion is atomic and blocked while any stock or production history remains", () => {
  const serviceStart = html.indexOf("deleteInventoryItem(itemId, db = window.DB)");
  const serviceEnd = html.indexOf("saveParty(kind, data, db = window.DB)", serviceStart);
  assert.ok(serviceStart >= 0 && serviceEnd > serviceStart, "atomic inventory item deletion service must exist");
  const service = html.slice(serviceStart, serviceEnd);
  for (const marker of [
    'AuthService.assert("delete", "warehouses")',
    'this.runAtomic(',
    '(d.purchases || []).some',
    '(d.stockTx || []).some',
    '(d.stockTransfers || []).some',
    '(d.inventoryBatches || []).some',
    '(d.cycles || []).some',
    'log.feedItemId === itemId',
    'item.openingQty',
    'لا يمكن حذف الصنف لارتباطه',
    'd.items = (d.items || []).filter'
  ]) assert.ok(service.includes(marker), "missing inventory deletion safeguard: " + marker);

  const uiStart = html.indexOf("Views._deleteItem = function(itemId)");
  const uiEnd = html.indexOf("\n};", uiStart);
  assert.ok(uiStart >= 0 && uiEnd > uiStart, "inventory item delete UI must exist");
  const ui = html.slice(uiStart, uiEnd);
  assert.match(ui, /TxService\.deleteInventoryItem\(itemId\)/);
  assert.doesNotMatch(ui, /DB\.items\s*=|StorageEngine\.save\(DB\)/);
  assert.match(ui, /catch\s*\(e\)/);
  assert.match(ui, /UI\.toast\(e\.message\s*\|\|.*?,\s*"danger"\)/);
  assert.match(html, /V7\.18 QA: preserve inventory items with transaction or production history/);
  assert.ok(smokeText.includes('x.name.includes("V7.18: منع حذف صنف مرتبط بحركات المخزون أو الدورة أو التشغيلات")'));
  assert.ok(smokeText.includes("expect(allocationQa).toHaveLength(53)"));
});


test("partner deletion preserves capital and liability history and refuses all referenced partners", () => {
  const serviceStart = html.indexOf("deletePartner(id, db = window.DB)");
  const serviceEnd = html.indexOf("deleteInventoryItem(itemId, db = window.DB)", serviceStart);
  assert.ok(serviceStart >= 0 && serviceEnd > serviceStart, "atomic partner deletion service must exist");
  const service = html.slice(serviceStart, serviceEnd);
  for (const marker of [
    'AuthService.assert("delete", "partners")',
    'this.runAtomic(',
    '(d.partnerTx || []).some',
    '(d.partnerLoans || []).some',
    '(d.expenses || []).some',
    '(d.purchases || []).some',
    '(d.dailyLabor || []).some',
    '(d.partyPayments || []).some',
    '(cycle.profitAllocationSnapshot || {}).partnerAllocations',
    'لا يمكن حذف الشريك لوجود مساهمات أو قروض',
    'd.partners = (d.partners || []).filter'
  ]) assert.ok(service.includes(marker), "missing partner deletion safeguard: " + marker);

  const handlers = [];
  let searchFrom = 0;
  while (true) {
    const start = html.indexOf("Views._deletePartner = function", searchFrom);
    if (start < 0) break;
    handlers.push(start);
    searchFrom = start + "Views._deletePartner = function".length;
  }
  assert.equal(handlers.length, 2, "both the legacy and active partner deletion handlers must be guarded");
  for (const start of handlers) {
    const end = html.indexOf("\n};", start);
    const handler = html.slice(start, end);
    assert.match(handler, /TxService\.deletePartner\(id\)/);
    assert.doesNotMatch(handler, /DB\.partners\s*=|StorageEngine\.save\(DB\)/);
    assert.match(handler, /catch\s*\(e\)/);
  }
  assert.match(html, /V7\.19 QA: preserve partner identity while historical capital and loan references exist/);
  assert.ok(smokeText.includes('x.name.includes("V7.19: منع حذف شريك له مساهمات أو قروض أو قيود تاريخية")'));
  assert.ok(smokeText.includes("expect(allocationQa).toHaveLength(53)"));
});

test("party balances and statements share invoice outstanding logic and integrity reports stale remaining caches", () => {
  const match = html.match(/getInvoiceRemaining\(invoice\)\s*\{([\s\S]*?)\n  \},\s*\n  getSupplierBalance/);
  assert.ok(match, "FinanceEngine invoice outstanding helper must exist");
  const getInvoiceRemaining = new Function("Utils", "return function(invoice) {" + match[1] + "};")({
    num(value, fallback = 0) { const n = Number(value); return Number.isFinite(n) ? n : fallback; },
    round(value, places = 2) { const factor = 10 ** places; return Math.round((value + Number.EPSILON) * factor) / factor; }
  });
  assert.equal(getInvoiceRemaining({ total: 1200, paid: 200, remaining: 0 }), 1000, "stored remaining must not override total minus paid");
  assert.equal(getInvoiceRemaining({ total: 900, paid: 300, remaining: 999 }), 600, "stale cache must not override the calculated amount");
  assert.equal(getInvoiceRemaining({ remaining: 75 }), 75, "legacy invoices without a total retain their stored outstanding amount");

  assert.match(html, /if \(p\.supplierId === supId\) bal \+= this\.getInvoiceRemaining\(p\)/);
  assert.match(html, /if \(s\.customerId === custId\) bal \+= this\.getInvoiceRemaining\(s\)/);
  assert.match(html, /Math\.max\(0, this\.getInvoiceRemaining\(invoice\)\)/);
  assert.match(html, /INVOICE_REMAINING_MISMATCH/);
  assert.match(html, /FinanceEngine\.getInvoiceRemaining\(p\)/);
  assert.match(html, /FinanceEngine\.getInvoiceRemaining\(s\)/);
  assert.ok(smokeText.includes('x.name.includes("V7.21: توحيد المتبقي في فواتير البيع والشراء مع كشف الحساب والميزانية")'));
  assert.ok(smokeText.includes("expect(allocationQa).toHaveLength(53)"));
});
