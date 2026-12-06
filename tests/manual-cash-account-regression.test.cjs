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
