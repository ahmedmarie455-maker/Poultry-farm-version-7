const test = require("node:test");
const assert = require("node:assert/strict");
const { calculate } = require("../js/partner-allocation-engine.js");

test("calculates management incentive before allocating the remaining investor pool", () => {
  const result = calculate({
    distributableProfitBeforeIncentive: 100000,
    managementRatePct: 10,
    partners: [
      { partnerId: "P1", name: "Manager partner", profitSharePct: 20, isManager: true },
      { partnerId: "P2", name: "Partner 2", profitSharePct: 80 }
    ]
  });
  assert.equal(result.managementIncentive, 10000);
  assert.equal(result.investorPool, 90000);
  assert.equal(result.allocations[0].amount, 18000);
  assert.equal(result.allocations[1].amount, 72000);
  assert.equal(result.managerTotalEntitlement, 28000);
});

test("does not assume a management rate when none is configured", () => {
  const result = calculate({
    distributableProfitBeforeIncentive: 50000,
    partners: [{ partnerId: "P1", profitSharePct: 100 }]
  });
  assert.equal(result.configured, false);
  assert.equal(result.managementRatePct, 0);
  assert.equal(result.managementIncentive, 0);
  assert.equal(result.investorPool, 50000);
});

test("zero or negative distributable profit creates no percentage incentive", () => {
  for (const profit of [0, -2500]) {
    const result = calculate({
      distributableProfitBeforeIncentive: profit,
      managementRatePct: 15,
      partners: [{ partnerId: "P1", profitSharePct: 100, isManager: true }]
    });
    assert.equal(result.managementIncentive, 0);
    assert.equal(result.investorPool, 0);
    assert.equal(result.managerTotalEntitlement, 0);
    assert.equal(result.hasDistributableProfit, false);
  }
});

test("keeps unallocated investor share visible instead of silently reallocating it", () => {
  const result = calculate({
    distributableProfitBeforeIncentive: 10000,
    managementRatePct: 10,
    partners: [{ partnerId: "P1", profitSharePct: 60 }]
  });
  assert.equal(result.investorPool, 9000);
  assert.equal(result.partnerAllocatedTotal, 5400);
  assert.equal(result.unallocatedInvestorPool, 3600);
});

test("rejects invalid management rates and partner percentages", () => {
  assert.throws(() => calculate({ distributableProfitBeforeIncentive: 100, managementRatePct: 101 }), /between 0 and 100/);
  assert.throws(() => calculate({ distributableProfitBeforeIncentive: 100, managementRatePct: 10, partners: [{ profitSharePct: 101 }] }), /between 0 and 100/);
  assert.throws(() => calculate({ distributableProfitBeforeIncentive: 100, managementRatePct: 10, partners: [{ profitSharePct: 70 }, { profitSharePct: 40 }] }), /cannot exceed 100/);
});

test("does not merge the manager's incentive into investment contribution or share percentage", () => {
  const result = calculate({
    distributableProfitBeforeIncentive: 20000,
    managementRatePct: 5,
    partners: [{ partnerId: "P1", profitSharePct: 25, isManager: true }]
  });
  assert.equal(result.allocations[0].profitSharePct, 25);
  assert.equal(result.allocations[0].amount, 4750);
  assert.equal(result.managementIncentive, 1000);
  assert.equal(result.managerTotalEntitlement, 5750);
});
