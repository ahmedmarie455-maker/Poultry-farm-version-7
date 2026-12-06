const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("index.html", "utf8");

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
