# Mar3y ERP — Cloud transaction and migration design

## Status

This is the design boundary for the next cloud phase. The current cloud workspace is still read-only. No local business records are being uploaded by this work.

## Source transaction behavior confirmed in the current v7 code

- **Purchases**: one invoice header with supplier, cycle, warehouse, multiple item lines, quantities, unit prices, total, paid amount, and remaining balance. Saving creates stock-in movements and recalculates moving weighted average cost (MWAC). A paid amount creates a cash, bank, or partner-direct linked effect.
- **Sales**: one invoice with customer, cycle, bird count, total live weight, average weight, price per kg, total, paid, and remaining. It validates the available bird count after mortality and earlier sales. Collection creates a cash/bank linked effect.
- **Expenses**: amount, category, cycle, capital-vs-operating flag, payment method, account, and optional partner. When a partner pays a company expense or purchase directly from personal funds, the confirmed policy is to treat it as additional partner capital: debit the appropriate expense, inventory, WIP, deposit, or fixed-asset account and credit partner capital (system key `partner_capital`, account 3100), with the partner ID on the journal line. Do not record a company cash/bank movement or credit partner current account 3300 for this event.
- **Other revenues**: amount, category, cycle, and collection method.
- **Partner transactions and loans**: capital/current-account movements and loans are different liability/equity events; they must not be combined into one balance.
- **Party payments**: supplier settlement is an outflow; customer collection is an inflow.
- **Stock movements**: are linked to their originating document and carry item, warehouse, date, direction, quantity, and unit cost.

## Accounting model

The cloud ledger already has a chart of accounts, accounting periods, journal entries, journal lines, and guarded journal posting/reversal functions. This is the accounting source of truth. Transaction tables must never maintain a second independently editable balance.

A committed business transaction should be one database transaction that:
1. validates the active organization membership and the caller's database role;
2. validates all referenced parties, cycles, inventory items, and warehouses belong to that organization;
3. validates date and open accounting period;
4. writes the source document and normalized lines;
5. writes stock movements when applicable;
6. creates a balanced journal using system-key accounts;
7. posts the journal through the existing posting rules;
8. stores an idempotency key and audit entry.

If any step fails, the database transaction must roll back as a whole. Client-side sequences of independent REST inserts are not an acceptable substitute.

## Documents and payments

Keep the source documents distinct:
- purchase invoice + purchase lines;
- live-bird sales invoice;
- expense record;
- other-revenue record;
- partner capital contribution (including a partner paying a company cost directly from personal funds);
- partner current-account transaction, only for a separately approved non-capital settlement;
- partner loan drawdown/repayment;
- supplier/customer payment.

Payments should support partial and multiple settlements rather than assuming a single paid amount permanently belongs on the invoice. The migration must preserve legacy paid/remaining values by creating an opening payment/settlement allocation, not by silently recomputing balances.

## Identifier and import rules

Local IDs such as `PUR-...`, `SAL-...`, `ITM-...` are not UUIDs and must never be cast to UUID. The eventual importer needs an organization-scoped mapping from source system + entity type + legacy ID to cloud UUID. Re-running an import must be idempotent. A repeated record must be updated or reported as a conflict, never duplicated.

The importer must be preview-first and report:
- duplicate/missing local IDs;
- broken cross-references;
- invalid dates, quantities, and amounts;
- documents whose target schema or mapping is not yet implemented;
- records excluded from migration (especially local user credentials, PINs, and device settings).

## Posting rules that must not be guessed

The code/schema phase must settle these before enabling financial writes:
- the exact system account for each expense category;
- inventory account selection by item category;
- the detailed operational classification for each partner-funded document (expense, inventory, WIP, refundable deposit asset, or fixed asset), while the credit treatment is confirmed as partner capital (3100);
- cash/bank account selection;
- cost of birds sold and its cycle cost basis;
- opening balances and migration date;
- behavior for closed periods, posted-document edits, voids, and reversals.

Partner-funded company costs are no longer an open policy decision: credit partner capital (3100) as confirmed by the user, keep loans in 2200, and do not automatically mutate ownership or explicit profit-share percentages. The remaining posting rules still need to be implemented and tested; keep cloud writes disabled. Posted financial documents must not be hard-deleted; corrections should use audited reversals/credit notes.
