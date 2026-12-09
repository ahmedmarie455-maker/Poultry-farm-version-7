const assert = require("node:assert/strict");
const { calculateByCapital } = require("../js/partner-allocation-engine.js");

const equal = (actual, expected, message) => assert.equal(actual, expected, message);
const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 0.011, message + ": " + actual + " != " + expected);

{
  const result = calculateByCapital({
    netProfit: 100000,
    partners: [
      { partnerId: "A", name: "Partner A", closingCapitalBalance: 60000 },
      { partnerId: "B", name: "Partner B", closingCapitalBalance: 40000 }
    ]
  });
  equal(result.managementRatePct, 25, "default management rate");
  equal(result.managementAllocation, 25000, "management allocation");
  equal(result.residualProfit, 75000, "residual profit");
  near(result.capitalPercentages[0].capitalPct, 60, "A capital percentage");
  near(result.capitalPercentages[0].allocation, 45000, "A residual allocation");
  near(result.capitalPercentages[1].allocation, 30000, "B residual allocation");
  equal(result.totalPartnerAllocation, 75000, "all residual profit allocated");
}

{
  const result = calculateByCapital({
    netProfit: 1000,
    managementRatePct: 20,
    partners: [
      { partnerId: "A", closingCapitalBalance: 100 },
      { partnerId: "B", closingCapitalBalance: 0 }
    ]
  });
  equal(result.managementAllocation, 200, "configurable management allocation");
  equal(result.capitalPercentages[1].allocation, 0, "zero-capital partner receives no allocation");
  equal(result.capitalPercentages[0].allocation, 800, "funded partner receives residual");
}

{
  const result = calculateByCapital({
    netProfit: -500,
    partners: [{ partnerId: "A", closingCapitalBalance: 1000 }]
  });
  equal(result.managementAllocation, 0, "no management allocation on loss");
  equal(result.residualProfit, 0, "no profit distribution on loss");
  equal(result.isDistributable, false, "loss is not distributable");
}

assert.throws(() => calculateByCapital({
  netProfit: 100,
  partners: [{ partnerId: "A", closingCapitalBalance: 0 }]
}), /positive closing partner capital/, "must reject profit distribution without capital");

assert.throws(() => calculateByCapital({
  netProfit: 100,
  partners: [{ partnerId: "A", closingCapitalBalance: -1 }]
}), /cannot be negative/, "must reject negative capital");

assert.throws(() => calculateByCapital({
  netProfit: 1000,
  managementRatePct: 100,
  partners: [{ partnerId: "A", closingCapitalBalance: 0 }]
}), /positive closing partner capital/, "100% management must not bypass the positive-capital requirement");

{
  const result = calculateByCapital({
    netProfit: 1000,
    managementRatePct: 100,
    partners: [{ partnerId: "A", closingCapitalBalance: 500 }]
  });
  equal(result.managementAllocation, 1000, "100% management allocation");
  equal(result.residualProfit, 0, "no residual partner pool");
  equal(result.capitalPercentages[0].capitalPct, 100, "funded partner capital percentage");
  equal(result.capitalPercentages[0].allocation, 0, "no partner allocation when management rate is 100%");
}


{
  const result = calculateByCapital({
    netProfit: 100000,
    managementRatePct: 25,
    partners: [
      { partnerId: "MANAGER", name: "Manager", closingCapitalBalance: 50000 },
      { partnerId: "INVESTOR", name: "Investor", closingCapitalBalance: 50000 }
    ]
  });
  equal(result.managementAllocation, 25000, "manager compensation remains separate from capital");
  equal(result.residualProfit, 75000, "residual pool after management compensation");
  equal(result.capitalPercentages[0].allocation, 37500, "manager's residual share based on 50% capital");
  equal(result.capitalPercentages[1].allocation, 37500, "other partner's residual share based on 50% capital");
  equal(result.managementAllocation + result.capitalPercentages[0].allocation, 62500, "manager total combines distinct management and capital entitlements");
}

console.log("Partner allocation engine tests passed.");
