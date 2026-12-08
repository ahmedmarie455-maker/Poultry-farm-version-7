# Accounting Account Mapping — Mar3y Poultry ERP

**Status:** Design proposal only — not a posting configuration  
**Target:** `Poultry-farm-version-7`, branch `feature/supabase-auth-integration`, PR #1  
**Currency:** EGP (the current organization/base-currency configuration)  
**Production safety:** No financial write path is enabled by this document. No production rows, balances, migrations, or published files are changed by this design.

## 1. Existing chart of accounts verified in Supabase

Use `system_key` as the stable application identifier. Do not bind application logic to account UUIDs, display names, or numeric codes alone. Resolve the account by `organization_id + system_key`, then verify it is active and postable before building journal lines.

| Code | Account | System key | Intended role |
|---|---|---|---|
| 1110 | Main cash | `cash_main` | Cash control account |
| 1120 | Bank accounts | `bank_accounts` | Bank control account |
| 1200 | Accounts receivable | `accounts_receivable` | Customer control account |
| 1310 | Feed inventory | `feed_inventory` | Feed stock |
| 1320 | Medicine and vaccines inventory | `medicine_inventory` | Medicine stock |
| 1330 | Other farm supplies inventory | `supplies_inventory` | Bedding and other supplies stock |
| 1400 | Growing flock / production WIP | `growing_flock_wip` | Accumulated production cost |
| 1510 | Farm buildings and equipment | `farm_fixed_assets` | Capitalized fixed assets |
| 1590 | Accumulated depreciation | `accumulated_depreciation` | Contra-asset |
| 2110 | Supplier payables | `supplier_payables` | Supplier control account |
| 2200 | Partner loans payable | `partner_loans_payable` | Partner loans only |
| 2300 | Accrued expenses | `accrued_expenses` | Accrued obligations |
| 3100 | Partner capital | `partner_capital` | Formal capital contributions |
| 3200 | Retained earnings | `retained_earnings` | Accumulated retained result |
| 3300 | Partner current accounts | `partner_current_accounts` | Partner settlement/current account |
| 4100 | Live poultry sales | `live_poultry_sales` | Main poultry revenue |
| 4200 | Manure and by-product sales | `byproduct_sales` | By-product revenue |
| 4900 | Other revenue | `other_revenue` | Other revenue |
| 5100 | Cost of birds sold | `cost_of_birds_sold` | Cost of sales for birds |
| 6100 | Salaries and wages | `salaries_wages` | Wage expense |
| 6200 | Electricity and fuel | `electricity_fuel` | Utilities and fuel |
| 6300 | Veterinary and treatment expenses | `veterinary_expenses` | Veterinary services/treatments |
| 6400 | Rent expense | `rent_expense` | Rent recognised in the period |
| 6500 | Transportation and loading | `transport_expense` | Transport and loading |
| 6600 | Repairs and maintenance | `repairs_maintenance` | Repairs and maintenance |
| 6700 | Depreciation expense | `depreciation_expense` | Period depreciation |
| 6800 | Administration and other expenses | `administration_expenses` | General operating/admin expense |

The chart also has non-postable parent/group accounts (1000, 1100, 1300, 1500, 2000, 2100, 3000, 4000, 5000, 6000). They are for reporting hierarchy only and must never receive journal lines.

## 2. Proposed source-to-ledger mapping

The posting examples below assume the invoice/payment split is represented explicitly. An invoice and a settlement may be created in one database RPC, but they remain separate source records/journal events so that partial and multiple payments are auditable.

| Business event | Debit | Credit | Required dimensions / guard |
|---|---|---|---|
| Feed purchase invoice | Feed inventory (`feed_inventory`) | Supplier payables (`supplier_payables`) | Supplier party on payable line; inventory movement per line |
| Medicine/vaccine purchase invoice | Medicine inventory (`medicine_inventory`) | Supplier payables (`supplier_payables`) | Supplier party; item and warehouse |
| Bedding/general farm-supplies purchase | Other farm supplies (`supplies_inventory`) | Supplier payables (`supplier_payables`) | Do not expense stocked material at purchase |
| Supplier payment | Supplier payables (`supplier_payables`) | Cash (`cash_main`) or bank (`bank_accounts`) | Supplier party; selected financial account; invoice allocation |
| Customer poultry invoice | Accounts receivable (`accounts_receivable`) | Live poultry sales (`live_poultry_sales`) | Customer party when any balance remains; cycle reference |
| Customer collection | Cash/bank | Accounts receivable (`accounts_receivable`) | Customer party; payment allocation |
| Other revenue — manure/by-products | Cash/bank or receivable | By-product sales (`byproduct_sales`) | Customer/receipt reference as applicable |
| Other miscellaneous revenue | Cash/bank or receivable | Other revenue (`other_revenue`) | Explicit category and source reference |
| Operating expense paid by company | Appropriate expense account | Cash/bank | Explicit category, payment source, optional cycle/farm dimension |
| Expense or purchase amount paid directly by a partner on behalf of the company | Appropriate expense, WIP, inventory, refundable deposit asset, or fixed asset | Partner capital (`partner_capital`) | Treat as an additional capital contribution, not a company cash movement or partner loan; attach the partner party to the credit line |
| Formal partner capital contribution | Cash/bank | Partner capital (`partner_capital`) | Partner party; requires capital transaction type |
| Formal capital returned | Partner capital (`partner_capital`) | Cash/bank | Partner party; must be approved and recorded as capital reduction |
| Partner loan received | Cash/bank | Partner loans payable (`partner_loans_payable`) | Partner party; loan agreement/reference |
| Partner loan repayment | Partner loans payable (`partner_loans_payable`) | Cash/bank | Partner party; cannot exceed outstanding loan |
| Fixed-asset acquisition | Farm buildings/equipment (`farm_fixed_assets`) | Cash/bank, supplier payable, or partner capital (`partner_capital`) when paid personally by a partner | Asset register link and capitalisation criteria; for a partner-paid acquisition, credit 3100 and record the partner dimension |
| Depreciation | Depreciation expense (`depreciation_expense`) | Accumulated depreciation (`accumulated_depreciation`) | Asset, period, and unique depreciation run |
| Feed consumed by a flock | Growing flock WIP (`growing_flock_wip`) | Feed inventory (`feed_inventory`) | Cycle, item, quantity, cost layer/valuation |
| Medicine/supplies consumed by a flock | Growing flock WIP (`growing_flock_wip`) | Relevant inventory account | Cycle, item, quantity, cost layer/valuation |
| Cost of birds sold | Cost of birds sold (`cost_of_birds_sold`) | Growing flock WIP (`growing_flock_wip`) | Only after the cycle cost-allocation method is approved and tested |

### Important posting details

- **Purchases:** Post the full invoice value to inventory and supplier payable first. Record ordinary company-funded settlements against that payable. If a partner pays the supplier directly on the company's behalf, credit partner capital (3100) for the amount paid and leave only the unpaid remainder in supplier payables (2110). Do not create a cash/bank movement for funds that never entered company custody. If a purchase has no supplier, it must be fully settled at creation; do not leave an unassigned payable balance.
- **Sales:** Post the invoice to receivables and poultry revenue, then record collection against receivables. A walk-in sale without a customer must be fully paid; otherwise require a customer record. The same RPC can save both invoice and initial collection atomically.
- **Payments:** Supplier payments reduce payables; customer receipts reduce receivables. They are not new expenses or revenue. Keep invoice allocations so one payment can settle multiple invoices and one invoice can have multiple partial payments.
- **Inventory:** A purchase receipt increases stock. Consumption decreases inventory and either increases flock WIP or an approved expense account. A transfer between warehouses changes location/warehouse sub-ledgers, not total inventory value or profit. Stock-count adjustments need a dedicated approved offset account and documented reason.
- **Partner-paid expenses and purchases — confirmed policy:** When a partner pays a company expense, stock purchase, production cost, refundable company deposit, or fixed-asset acquisition directly from personal funds, treat the amount as an additional capital contribution. Debit the appropriate destination account (expense, WIP, inventory, deposit asset, or fixed asset) and credit partner capital (3100), with `party_type='partner'` and the partner UUID on the credit journal line. Do not create a cash/bank movement, supplier payable for the portion already paid by the partner, or a partner-current-account (3300) balance for this event. For a partly unpaid supplier invoice, credit 3100 for the partner-paid part and 2110 for the unpaid part.
- **Partner loans:** Keep them exclusively in 2200. Do not count a loan as ownership, capital contribution, or profit share. A partner loan must be explicitly recorded as a loan; it must not be inferred from the fact that a partner paid a company cost.
- **Ownership and profit allocation:** Posting a capital contribution changes the partner's recorded capital balance only. It must not silently rewrite legal ownership percentages or explicit profit-share percentages. Any automatic contribution-based profit-share calculation remains a separate, documented partnership policy and must be tested independently.
- **Manual cash/bank vouchers:** Require an explicit counter-account and reason. Internal transfers between cash and bank accounts are balance-sheet movements, not revenue or expense.
- **Posted transactions:** No hard delete. Corrections use an approved reversal/credit note/new replacement document, preserving the original source and journal audit trail.

## 3. Expense category defaults from the current app

These are proposed defaults only. A category is not a substitute for deciding whether a cost is inventory, flock WIP, a fixed asset, a prepaid amount, or a period expense.

| Current app category | Proposed default | Conditions / caveats |
|---|---|---|
| إيجار المزرعة | Rent expense (`rent_expense`) | Only the portion attributable to the current period. Advance rent needs a prepaid-rent asset first. |
| كهرباء وتدفئة (غاز/سولار) | Electricity and fuel (`electricity_fuel`) | Cycle allocation may be needed for production-cost reporting. |
| نشارة وفرشة | Supplies inventory (`supplies_inventory`) when stocked | On use, allocate to flock WIP or an approved operating expense policy; do not automatically post all purchases to repairs. |
| أدوية وتحصينات | Medicine inventory (`medicine_inventory`) when stocked | On administration/consumption, allocate to flock WIP; veterinary service invoices can use `veterinary_expenses`. |
| رواتب وعمالة | Salaries and wages (`salaries_wages`) | Direct cycle labour may be allocated to WIP if the costing policy requires it. |
| نقل وتحميل | Transportation and loading (`transport_expense`) | Decide whether inbound freight is part of inventory cost or a period expense. |
| صيانة وتطهير | Repairs and maintenance (`repairs_maintenance`) | Consumable disinfectants are supplies; material upgrades that extend useful life may qualify as fixed assets. |
| مصروفات أخرى | Administration and other expenses (`administration_expenses`) | Require an explicit reviewed category/account; never let AI infer a posting account from free text alone. |

## 4. Production-cycle costing decisions that must be resolved

The existing chart contains WIP (1400) and cost of birds sold (5100), but the current local P&L calculates chick, feed, rent, and operating costs using a different calculation path. Cloud postings must not be enabled until the two models reconcile.

1. **Chicks:** Confirm whether chick purchase/placement is debited to flock WIP when the cycle starts, and the exact source of the chick cost and supplier.
2. **Feed and veterinary stock:** Confirm that stock is expensed to WIP only when actually consumed, not when purchased.
3. **Shared costs:** Decide which cycle-linked costs (rent, electricity, labour, transport) enter WIP versus current-period expenses, and how shared costs are allocated between cycles.
4. **Sales cost basis:** Choose and test how the cost of birds sold is calculated (for example, a cycle average cost per live bird with a documented mortality treatment). Do not post 5100 using sales revenue, selling price, or an unverified estimate.
5. **Mortality:** Decide whether ordinary mortality is absorbed into the cost of surviving birds and abnormal mortality is charged to a separate loss account. The current chart has no dedicated flock-mortality loss account.
6. **Cycle close:** Specify the final WIP reconciliation when a cycle is completed, including unsold birds, remaining stock, mortality, and cost variance.

## 5. Chart gaps and supporting sub-ledgers

The existing chart is a useful base, but these items are not currently represented clearly enough to post safely:

| Gap | Required design |
|---|---|
| Multiple physical cash boxes and bank accounts | Map each app treasury/bank record to a distinct postable GL sub-account (or a formally designed cash/bank sub-ledger). Do not collapse several balances into one 1110/1120 total without a way to reconcile each physical account. |
| Refundable landlord/security deposit | Add a separate deposit asset account. It is not rent expense and is not partner capital simply because a partner paid it. |
| Advance rent | Add prepaid rent (asset); release it to rent expense over the covered months. |
| Partner refundable deposits | Add a separate liability account if the company owes the partner a refundable amount; do not mix with 3100 capital or 2200 loans. A partner-paid deposit made for the company under the confirmed capital policy is debited to the appropriate deposit asset and credited to 3100. |
| Flock mortality / inventory variance | Add approved loss/variance accounts and explicit normal-vs-abnormal mortality policy before enabling automatic postings. |
| Opening customer/supplier/stock/cash balances | Define an opening-balance journal and a reviewed opening-balance clearing account; reconcile to source statements and a chosen cutover date. |
| Partner profit distributions | Define approval and whether distributions pass through retained earnings and/or a partner payable/current account. Computed profit-share percentages alone must never create a financial posting. |
| Returns and credit notes | Define purchase returns, sales returns, and their stock/payment/receivable effects before allowing edits to posted invoices. |

## 6. Required transaction architecture

A financial save must be a **single PostgreSQL database transaction**, called through a narrowly scoped database function/RPC. The function should validate the authenticated user and organisation role, validate every referenced party/cycle/item/warehouse/account belongs to the same organisation, check the accounting period, write the business document and its lines, write stock movements, create balanced journal(s), post them, and write audit records. Any failure must roll back all of those writes.

Required safeguards:

1. Generate a stable operation UUID/idempotency key once on the client and persist it in the offline outbox. Retrying the same operation must return the original result, not create another invoice, movement, payment, or journal.
2. Enforce organisation-scoped uniqueness for document idempotency keys and journal idempotency keys. Reject reuse of the same key with a different payload (store/compare a canonical payload hash).
3. Require non-empty idempotency keys for all stock movements created by financial/operational RPCs; the current unique index alone allows multiple NULL keys.
4. Use a distinct source record ID for each journal source event (invoice, payment, stock consumption, reversal). Do not use one source ID for two posted journals where the current unique source index forbids it.
5. Store invoice header, invoice lines, payment header, payment allocations, stock movements, journals, and audit events in the same RPC transaction where they are caused by one user action.
6. Keep posted journal lines immutable. Correct posted records using reversal/credit-note flows, never direct balance edits.
7. Use system account keys and organisation-scoped lookups, not hard-coded UUIDs. Validate that every target account is active and postable.
8. Check party type and party ID against the corresponding organisation-scoped supplier/customer/partner row; `journal_lines.party_id` must not be trusted simply because it is a UUID.
9. Keep secrets/service-role keys out of the browser. Exposed tables require explicit grants and correct RLS; business writes should go through the approved database function/RPC boundary.
10. Treat timeout/lost-response retries and duplicate button submissions as normal cases. Idempotency is required even when a client library does not automatically retry a particular HTTP method.

Recommended initial RPC boundaries (names are illustrative, not committed API contracts):

- `create_purchase_with_payment`
- `create_sales_invoice_with_collection`
- `record_supplier_payment`
- `record_customer_receipt`
- `record_expense`
- `record_other_revenue`
- `record_partner_capital_or_current_account_tx`
- `record_partner_loan_tx`
- `consume_inventory_for_cycle`
- `transfer_stock_between_warehouses`
- `post_manual_cash_bank_voucher`

Use one RPC per cohesive business command, not a sequence of client-side inserts followed by a separate post call.

## 7. Migration and cutover rules

- Do not cast legacy local IDs such as `PUR-...`, `SAL-...`, `EXP-...`, `PTX-...` to UUIDs. Keep a scoped legacy-ID mapping to new UUIDs.
- Preserve original invoice totals, paid amounts, remaining balances, dates, parties, cycles, and stock history. Do not recompute historical balances from current settings or current item costs.
- Migrate historical invoice payments as payment records/allocations. Do not represent old paid amounts as fresh income or expenses at cutover.
- Pick and approve a cutover date; create opening journals for cash, bank, receivables, payables, inventory, fixed assets, partner capital/current balances, partner loans, and any security/prepaid deposits. Reconcile every opening journal before enabling live posting.
- Keep import preview read-only until duplicate/orphan checks, totals, and reconciliation differences are resolved.
- The existing source code and current cloud workspace are not yet proof that old local transactions have been migrated or that cloud writes are safe.

## 8. Decisions required before posting is enabled

These are the remaining policy decisions, not coding details. The system should remain read-only until they are confirmed:

- **Resolved — partner-paid company costs:** The user confirmed that costs paid directly by a partner from personal funds are additional partner capital contributions. Credit 3100 (`partner_capital`) and tag the partner on the journal line; do not credit 3300 or record a fictitious company cash receipt. Keep loans separate in 2200. The journal posting must not itself change legal ownership percentages or explicit profit-share percentages.
- Is the EGP 50,000 landlord deposit refundable security, advance rent, or another payment? If refundable, record it as an asset, not rent expense.
- Should cycle-linked rent, energy, labour, transport, bedding and veterinary costs be accumulated in WIP or expensed as incurred? Define rules for shared costs.
- What mortality method is used for normal and abnormal mortality?
- What is the approved cost-of-birds-sold method at each sale and at cycle close?
- Are there multiple cash boxes/bank accounts, and should each be reconciled to its own GL sub-account?
- What date is the accounting cutover, and what opening balances are approved?

Remaining decisions include the treatment of the EGP 50,000 landlord deposit (refundable security versus advance rent), cycle cost allocation, normal/abnormal mortality, cost of birds sold, cash/bank account reconciliation, and the accounting cutover/opening balances.

## 9. Current implementation boundary

Already present in the connected Supabase database: the chart of accounts, accounting periods, journal headers/lines, RLS, journal immutability guards, `post_journal_entry`, `reverse_journal_entry`, and the master-data/inventory ledger tables. The last two database migrations in the repository add master data and indexes.

Implemented in Staging since the original mapping review: the atomic purchase invoice header/line tables; `create_purchase_invoice(jsonb)`; finance-only inventory account mapping; purchase receipt stock movements; purchase journal posting; and same-payload idempotency. The new path only supports supplier credit and direct partner funding (3100 for the partner-paid portion, 2110 for the unpaid remainder). It has passed a rollback-only integration test. It is not yet wired to the legacy Purchases screen. Still not implemented: company cash/bank purchase settlements and allocations; purchase returns/credit notes; sales invoice/receipt tables and RPCs; expense/revenue cloud writes; partner loans/current-account workflows; cycle WIP/COGS costing journals; full reversal/void UI; local-to-cloud migration; and browser end-to-end tests for the new purchase screen.

**No production schema changes or financial writes are authorized by this mapping document.** The next implementation step is to resolve the policy decisions, then build and test a staging-safe transaction RPC with idempotency and balanced journals.


## 10. First purchase RPC — supported and unsupported boundaries

The first Staging-only purchase command posts a stock receipt with a balanced journal in one database transaction. Each inventory item has a finance-managed `inventory_account_key` limited to `feed_inventory`, `medicine_inventory`, or `supplies_inventory`. It must be configured using the finance-only RPC; a missing mapping blocks the purchase. Do not silently choose an inventory GL account from free-text item category.

Supported journal:
- Debit each mapped inventory account for the purchase line total.
- Credit partner capital 3100 for the partner-paid portion, tagged with the partner ID.
- Credit supplier payables 2110 for the unpaid remainder, tagged with the supplier ID.

This does not represent a company cash/bank payment. The cloud treasury account mapping and payment allocation model are not ready, so cash/bank-funded purchases are not supported by this RPC. Partner-funded portion plus supplier-credit portion must equal the invoice total. The same idempotency key and same payload replay the original document; a changed payload with the same key is rejected.

The purchase RPC, inventory mapping RPC, and supporting indexes are Staging-only. The legacy Purchases screen has not been wired to this RPC, so normal app entries still remain local. Never use this narrow slice as evidence that the full financial posting policy is approved or live in Production.


## 11. Legacy customer/supplier ledger boundary — invoice allocation not implemented

The current local customer/supplier ledger supports party-level balances and chronological statements. Initial amounts paid on an invoice are stored on that invoice; later receipts/payments are stored as separate `partyPayments` rows linked to the customer or supplier, and their cash/bank/partner funding effects are linked to the payment record.

**This is not invoice-level payment allocation.** A later payment reduces the party's aggregate balance, but the app does not store an allocation from that payment to one or more specific invoices. It therefore cannot reliably report which invoice a later payment settled or each invoice's remaining balance after later payments. The statement shows the invoice and payment as separate account-level movements. Users should put a relevant invoice reference in the payment notes, but that note is not an allocation or proof of settlement of that invoice.

The current party-payment screen also has no dedicated edit/void workflow. Review the amount, date, party, method and cash/bank account before saving.

Party-payment amounts are normalized to two decimal places before the party row and its linked cash/bank/partner funding effect are persisted. Amounts that round to zero are rejected, preventing a sub-cent entry from appearing as zero in reports while leaving a hidden ledger movement. Regression coverage checks that customer receipts, supplier bank payments and supplier payments funded directly by a partner reconcile to the corresponding party balance, bank balance and partner capital without creating a fictitious cash movement. Do not represent the legacy party-payment ledger as a full receivables/payables subledger with invoice settlement.

A future invoice-allocation implementation needs an explicit allocation record per payment/invoice pair, validation against the party and invoice, protections for edits/deletions of invoices that have allocations, and a reviewed correction/reversal workflow. It must preserve the existing account-level opening balances and advances, and must not double-count amounts already stored in an invoice's `paid` field. Do not silently invent FIFO allocation or automatically distribute a payment across invoices without an approved rule.


## 12. Refundable partner deposits — correct cash path

Under the confirmed policy, a refundable company deposit funded by a partner is an identifiable company asset and a partner capital contribution. There are two valid cash paths:

- **Partner pays the landlord directly:** record the refundable deposit with `accountMethod = مباشر`. This records the deposit asset and partner capital; do not create a fictitious company cash/bank receipt or a second outgoing company movement.
- **The partner first transfers the money into company custody:** record the refundable-deposit contribution against the actual treasury or bank account, then record one separate outgoing cash/bank movement when the company pays the landlord. The outgoing movement should include a clear note/reference such as the landlord, deposit purpose and receipt number. Do not leave the incoming money recorded as available company cash after it has been paid away, and do not record the outgoing payment twice.

The partner transaction screen displays this distinction when `تأمين مسترد` is selected. The in-app QA covers the direct route and both treasury and bank two-step routes, including the resulting cash/bank balances, partner capital, deposit asset and Balance Sheet variance. This is a local-ledger control; it does not create a formal cloud journal or a landlord sub-ledger.


## 13. Missing-target edit/delete guards

Financial transaction services must not turn an edit request with an unknown record ID into a new record under edit permission. Purchase, sales, expense, other-revenue, daily-labor, partner-transaction and partner-loan edit paths now reject missing targets before writing linked cash, stock or audit records. Sale deletion likewise rejects a missing invoice rather than recording a successful no-op deletion. These checks prevent mislabeled audit events and accidental duplicate financial documents. An isolated in-app QA scenario verifies rejection and a byte-for-byte unchanged set of affected records and linked ledgers.


## 14. Multi-line local purchase invoices

The local purchase editor now supports one or more invoice lines. Each line carries its own item, warehouse, quantity and unit price; the invoice total is recalculated from the line totals. Editing an existing invoice reopens all saved lines. The existing transaction service remains the single write path, recalculating MWAC and replacing the invoice's linked cash/bank/partner settlement rather than posting a duplicate.

The in-app QA scenario creates a two-line invoice, checks each item's quantity and unit cost, edits both lines and changes settlement from treasury to bank, then deletes the invoice and verifies linked stock and bank movements are reversed. This improves the local invoice editor; it does not by itself constitute real-company Staging acceptance, cloud purchase invoice posting, or formal COGS.

The local Balance Sheet presentation shows refundable company deposits funded by partners under assets (`refundableDepositsAsset`) and outstanding partner loans under liabilities (`partnerLoansLiability`).

The customer/supplier opening-balance form explains its sign convention: positive means a customer receivable or supplier payable; negative means a customer advance or supplier prepayment. The active payables view must not present refundable partner-funded deposits as liabilities. Its third KPI now reports customer advances (including unassigned advances) instead. Partner capital transactions, expenses, other revenues, partner loans and linked cash effects are normalized to two decimal places before saving; values that round to zero are rejected. Editing a partner-loan repayment checks the outstanding amount excluding the repayment row being replaced, then replaces the old linked bank/cash effect. This avoids false rejection of a valid increase and avoids duplicate funding movements. Chronological MWAC receipts first offset any pre-existing negative quantity in that warehouse; only the receipt quantity remaining after covering the negative balance contributes to the value of positive on-hand stock. This prevents a historical shortage from inflating the unit cost of the physical stock that remains. The historical negative-stock warning is retained for review. This is an inventory-valuation correction only; it does not post formal COGS or resolve the still-open COGS/accounting policy. Inventory exports now emit one row per item/warehouse using that warehouse's chronological MWAC quantity, average cost and value; legacy items without warehouse movement history retain their recorded item quantity/cost in a fallback row. The exported management P&L explicitly labels itself as an estimate, not a final accrual statement or audited accounts. Under the confirmed policy, a refundable deposit remains a company asset funded by partner capital; it is not recorded as a company liability solely because it is refundable to the landlord. The visible statement component rows include both balances so users can reconcile the displayed totals.

## Cycle-linked local purchase controls — 8 December 2026

A purchase invoice assigned to a production cycle must now reference an existing cycle that is open and unlocked, and its invoice date must fall within that cycle's permitted operating dates. Editing a previously cycle-linked purchase checks the original cycle before removing or replacing any invoice-linked stock or cash effects; an invoice from a closed/locked cycle cannot be edited even if the submitted replacement payload attempts to remove or change the cycle link. Deletion likewise checks the invoice's cycle before removing the invoice, linked stock movements, or settlement effects. Purchases left unassigned to a cycle remain valid for whole-farm purchases such as equipment and pre-opening purchases; those records are not forced into Cycle 1.

The in-app V7.15 QA scenario covers out-of-period rejection, a valid in-period invoice, rejection of new/edit/delete operations after cycle closure, and preservation of the original invoice and inventory value after rejected operations. The authenticated Staging browser smoke selects this scenario as part of the 46 Finance QA checks. This is a local purchase-ledger control and does not change the separate Staging cloud-purchase RPC workflow or create formal COGS postings.


## Direct partner settlement direction — V7.17

A direct partner payment records that the partner paid a company obligation on the company's behalf. It is therefore an outgoing funding/settlement path only (for example, a supplier payment or company expense) and increases the partner's contributed capital without inventing a company cash or bank receipt. It must not be used to record a customer collection, sales receipt, other revenue, or any incoming cash-effect transaction. Incoming customer/sales/revenue receipts must use an actual company treasury or bank account; a partner capital contribution is recorded separately when applicable. The transaction helper and the sales/revenue services enforce this boundary atomically.
