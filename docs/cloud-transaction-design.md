# Mar3y ERP — Cloud transaction and migration design

## Status

This remains the design boundary for the cloud finance phase. The workspace read layer is read-only, and no local business records are being uploaded. A narrow Staging-only purchase invoice RPC and finance-only inventory account mapping RPC now exist, but the legacy Purchases screen is not wired to them. The implemented purchase command supports only supplier credit and direct partner-funded amounts; cash/bank settlements and the wider finance workflow remain unavailable.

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

Partner-funded company costs are no longer an open policy decision: credit partner capital (3100) as confirmed by the user, keep loans in 2200, and do not automatically mutate ownership or explicit profit-share percentages. The remaining posting rules still need to be implemented and tested. The narrow Staging purchase RPC is an exception with an explicitly limited supported event; do not expand it or enable the legacy UI until the additional posting and cash/bank policies are implemented. Posted financial documents must not be hard-deleted; corrections should use audited reversals/credit notes.

## Partner profit allocation and management incentive policy

The following allocation policy is confirmed for the next partner-management design:

- Keep each real person as one partner record. A partner who also manages the farm must not be duplicated as a second "management partner".
- Calculate each partner's investment-profit percentage automatically from eligible capital contributions, following the v7.1 behavior: eligible establishment/CAPEX and operating/OPEX contributions participate in the basis. Partner loans, refundable deposits, management incentives, and profit withdrawals are excluded. Capital returns reduce the contributing partner's eligible basis. Explicit ownership percentages remain separate and are not recalculated by contributions.
- Calculate the manager's incentive as a separate percentage of distributable profit **before** deducting the manager incentive. Deduct that incentive from the distributable profit pool first, then allocate the remaining investor pool among partners by their investment-profit percentages.
- A person who is both a contributing partner and the manager receives both entitlements: their partner allocation plus the separate management incentive. The incentive must never be added to their capital contribution or investment-profit basis.
- Store the allocation rate, calculation base, period, calculated amount, approval/status, and resulting payable/settlement separately so historical approved allocations remain reproducible if later contributions or settings change.
- Do not assume a management incentive is an operating expense. Under this selected policy it is modeled initially as a profit-allocation/appropriation made from distributable profit before partner allocations. The final chart-of-accounts treatment, tax treatment, and legal agreement wording must be confirmed with the company's Egyptian accountant/legal adviser before production posting. If the parties instead structure it as a service fee or salary, it must be recognized as an expense before determining distributable profit, not deducted again as a profit allocation.

Formula:
- management incentive = distributable profit before incentive × management rate;
- investor pool = distributable profit before incentive − management incentive;
- partner allocation = investor pool × partner investment-profit percentage.

The management rate is an independently configurable agreement term; do not hard-code the illustrative 10% used in examples. The policy for periods with zero or negative distributable profit must prevent a positive percentage-based incentive unless a separately approved fixed/minimum compensation arrangement exists.

## Implementation status — partner allocation calculator

A pure calculation module now exists at `js/partner-allocation-engine.js` and is loaded by the app shell. It calculates the manager incentive from positive distributable profit before allocating the remaining investor pool, keeps the manager's investment allocation separate, and exposes any unallocated investor pool. Its automated tests cover the agreed formula, unset rates, zero/negative profit, invalid percentages, and a manager who is also an investor.

This is calculation groundwork only. It does not yet provide a user-facing configuration or approval workflow, persist period allocations, create payables/settlements, or post accounting journals. The module must not be treated as an enabled financial transaction feature. Cloud financial writes remain disabled.


## Implementation update — first purchase RPC (Staging only)

Implemented and applied migrations:

- `20261204180834_create_atomic_purchase_invoice.sql`
- `20261204181433_index_purchase_invoice_foreign_keys.sql`
- `20261204181618_add_inventory_account_mapping_rpc.sql`

The purchase RPC performs an atomic inventory receipt and purchase posting. It snapshots supplier/item/warehouse data, records invoice lines, writes stock-in movements, creates a balanced journal and audit event, and makes same-payload retries idempotent. Organization scope and finance-role authorization are checked in the database. Direct writes to purchase invoice tables are revoked; authenticated users may only read those tables under finance-role RLS. Inventory account mapping is configured through its own finance-only RPC and audited.

The deliberately limited posting rule is: debit the item's finance-approved inventory account; credit partner capital (3100) for the portion personally paid by a partner; credit supplier payables (2110) for the remaining amount. No cash/bank posting is supported in this slice. The operation rejects items without an approved inventory account mapping. The RPC is on Staging only and the existing local Purchases screen still does not invoke it.

A rollback-only Staging integration test passed: a two-line EGP 320 invoice generated two stock movements and a balanced journal (EGP 320 debit and credit), with EGP 100 partner capital and EGP 220 supplier payable. A retry returned the same invoice and journal and produced no duplicates. One audit event was generated. The entire test transaction was rolled back and fixture queries returned zero. A separate role test showed finance mapping succeeds with one audit event while a temporary storekeeper membership is rejected; that test also rolled back.

Not included: cash/bank settlements, supplier payment allocations, purchase returns/credit notes, posting edits/reversals through a full business UI, sales invoices and receipts, expense/revenue transactions, partner loan workflows, WIP consumption/COGS, or local-to-cloud migration. Cloud transaction client unit tests exist, but the legacy UI remains local-storage based for purchases. Do not represent the whole finance engine as enabled.


## Staging-only application service gate

The app-level `AuthService` now exposes `createCloudPurchaseInvoice`, `setCloudInventoryAccountMapping`, and `listCloudPurchaseInvoices`. The write wrappers hard-stop unless `?backend=staging` is explicitly selected, derive the organization ID from the active membership (rather than trusting a form-supplied organization), and require owner/admin/accountant membership. The shared transaction client remains loaded in the app shell and the service worker cache was bumped to v18. This is still a service/API integration only: the legacy Purchases screen has not been connected to these methods.
