(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.PartnerAllocationEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function money(value) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
  }

  function finiteNumber(value, label) {
    const number = Number(value);
    if (!Number.isFinite(number)) throw new TypeError(label + " must be a finite number");
    return number;
  }

  function calculateByCapital(input) {
    const args = input || {};
    const netProfit = finiteNumber(args.netProfit, "netProfit");
    const configured = args.managementRatePct !== null && args.managementRatePct !== undefined && args.managementRatePct !== "";
    const rate = configured ? finiteNumber(args.managementRatePct, "managementRatePct") : 25;
    if (rate < 0 || rate > 100) throw new RangeError("managementRatePct must be between 0 and 100");

    const partners = Array.isArray(args.partners) ? args.partners : [];
    const seen = new Set();
    const rows = partners.map((partner, index) => {
      const id = partner.partnerId == null ? "" : String(partner.partnerId);
      if (!id) throw new TypeError("partners[" + index + "].partnerId is required");
      if (seen.has(id)) throw new Error("Duplicate partnerId: " + id);
      seen.add(id);
      const capital = finiteNumber(partner.closingCapitalBalance, "partners[" + index + "].closingCapitalBalance");
      if (capital < 0) throw new RangeError("Closing capital balances cannot be negative");
      return { partnerId:id, name:partner.name == null ? "" : String(partner.name), closingCapitalBalance:money(capital) };
    });
    const totalCapital = money(rows.reduce((sum,row)=>sum+row.closingCapitalBalance,0));
    if (netProfit <= 0) {
      return { netProfit:money(netProfit), managementRatePct:rate, managementAllocation:0, residualProfit:0, totalCapital, capitalPercentages:rows.map(row=>({...row,capitalPct:0,allocation:0})), totalPartnerAllocation:0, isDistributable:false, reason:"non_positive_profit" };
    }
    const managementAllocation = money(netProfit * rate / 100);
    const residualProfit = money(netProfit - managementAllocation);
    if (residualProfit > 0 && totalCapital <= 0) throw new Error("Cannot distribute partner profit without positive closing partner capital.");
    let allocated = 0;
    const lastFundedIndex = rows.reduce((last,row,index) => row.closingCapitalBalance > 0 ? index : last, -1);
    const capitalPercentages = rows.map((row,index) => {
      const capitalPct = totalCapital > 0 ? money(row.closingCapitalBalance / totalCapital * 100) : 0;
      const allocation = row.closingCapitalBalance <= 0 ? 0 : index === lastFundedIndex
        ? money(residualProfit - allocated)
        : money(residualProfit * row.closingCapitalBalance / totalCapital);
      allocated = money(allocated + allocation);
      return {...row, capitalPct, allocation};
    });
    return { netProfit:money(netProfit), managementRatePct:rate, managementAllocation, residualProfit, totalCapital, capitalPercentages, totalPartnerAllocation:allocated, isDistributable:true, reason:null };
  }

  function calculate(input) {
    const args = input || {};
    const rawProfit = finiteNumber(args.distributableProfitBeforeIncentive, "distributableProfitBeforeIncentive");
    const configured = args.managementRatePct !== null && args.managementRatePct !== undefined && args.managementRatePct !== "";
    const rate = configured ? finiteNumber(args.managementRatePct, "managementRatePct") : 0;
    if (rate < 0 || rate > 100) throw new RangeError("managementRatePct must be between 0 and 100");

    const partners = Array.isArray(args.partners) ? args.partners : [];
    const rows = partners.map((partner, index) => {
      const pct = finiteNumber(partner.profitSharePct, "partners[" + index + "].profitSharePct");
      if (pct < 0 || pct > 100) throw new RangeError("Partner profit-share percentages must be between 0 and 100");
      return {
        partnerId: partner.partnerId == null ? null : String(partner.partnerId),
        name: partner.name == null ? "" : String(partner.name),
        isManager: partner.isManager === true,
        profitSharePct: pct
      };
    });
    const totalPct = rows.reduce((sum, row) => sum + row.profitSharePct, 0);
    if (totalPct > 100.000001) throw new RangeError("Total partner profit-share percentages cannot exceed 100");

    // A percentage incentive is payable only from positive distributable profit.
    const eligibleProfit = money(Math.max(0, rawProfit));
    const managementIncentive = money(eligibleProfit * rate / 100);
    const investorPool = money(eligibleProfit - managementIncentive);
    const allocations = rows.map(row => ({
      partnerId: row.partnerId,
      name: row.name,
      profitSharePct: row.profitSharePct,
      amount: money(investorPool * row.profitSharePct / 100),
      isManager: row.isManager
    }));
    const partnerAllocatedTotal = money(allocations.reduce((sum, row) => sum + row.amount, 0));
    const managerPartnerAllocation = money(allocations.filter(row => row.isManager).reduce((sum, row) => sum + row.amount, 0));

    return {
      configured,
      distributableProfitBeforeIncentive: money(rawProfit),
      eligibleProfit,
      managementRatePct: rate,
      managementIncentive,
      investorPool,
      allocations,
      partnerAllocatedTotal,
      unallocatedInvestorPool: money(Math.max(0, investorPool - partnerAllocatedTotal)),
      managerPartnerAllocation,
      managerTotalEntitlement: money(managementIncentive + managerPartnerAllocation),
      hasDistributableProfit: rawProfit > 0
    };
  }

  return Object.freeze({ calculate, calculateByCapital });
});
