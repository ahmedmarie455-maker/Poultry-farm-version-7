# Mar3y ERP — Final Integration and Profit Allocation Policy

Status: approved business rules for implementation; not yet deployed to production.

## Integration invariants

- Preserve all existing branch histories and commits. Do not delete or rewrite feature branches.
- The final candidate must retain Supabase email/password authentication, password recovery/callback flow, authorization/RLS migrations, cloud purchase workflows, browser regression tests, and Google Apps Script / Google Drive backup functionality.
- Do not merge the older Local-First backup branch wholesale over the newer application. Port and reconcile its backup functionality against the selected current application architecture.
- Do not change GitHub Pages production source or merge to `main` until the release candidate passes review and validation.
- Keep production data and Supabase migrations untouched unless a reviewed migration is explicitly required and approved. Security-grant hardening has been applied to Staging only and tracked as a migration.

## Company-wide transactions vs cycle-linked transactions

- A cycle link is optional for general company transactions. Leave the cycle field blank for pre-opening expenses, company setup costs, equipment purchases, and other transactions that are not attributable to one production cycle.
- Capital equipment and setup assets should be recorded as CAPEX. CAPEX is excluded from the current operational cycle-profit calculation. Register a fixed asset when depreciation tracking is required; otherwise, legacy CAPEX remains visible as unregistered capital expenditure.
- A pre-opening OPEX expense dated before the first cycle start remains a company-level expense. It appears in the whole-farm cumulative income statement, but it is not silently charged to the first cycle's profit-close snapshot.
- A transaction with a cycle selected is validated against that cycle's date range. Bird sales and daily production logs remain cycle-specific because their quantities must reconcile to a flock.
- An unlinked non-CAPEX operating expense dated within a cycle's operating period is treated as unallocated overhead. Cycle close remains blocked until that cost is assigned to the relevant cycle or split across the affected cycles without changing its total. This prevents a cycle's profit from being overstated by omitting shared overhead.

## Partner capital and profit allocation policy

The application must distinguish three concepts:
1. Partner capital balance (the actual, unrepaid capital currently invested).
2. Manager's profit-linked management share.
3. Residual profit distribution to capital providers.

### Capital balance

For each partner, maintain a running capital account:
- Approved cash contributions increase capital.
- A partner's direct payment for an approved company asset or shared/company expense is recorded once as a capital contribution from that partner, with the corresponding asset/expense transaction. Never double-count the same payment.
- A genuine return of capital decreases the partner's capital balance.
- A refundable lease/security deposit paid by a partner on behalf of the company is included as that partner's capital contribution, because the partner first funds the company and the company then pays the deposit. Record the company deposit asset and the partner capital contribution as linked entries exactly once; do not count the same cash movement twice.
- A partner loan is a liability, not capital, unless formally reclassified and approved as capital.
- Profit distributions are separate from return of capital and must not silently reduce capital balances.
- Keep transaction-level audit history and approval/reference links. Deposits remain separately identifiable as company assets for balance-sheet reporting, while their partner funding remains included in unrepaid partner capital.

At cycle close, calculate each partner's capital percentage from their positive, unrepaid capital balance at that closing point:

`partner capital percentage = partner closing capital balance / total closing capital balances`

No fixed partner profit-share percentages are used.

### Manager's separate funding participation

The person receiving the management share is also a named capital-contributing partner for funding purposes. This funding obligation is separate from, and does not replace or reduce, the management share:

- The manager funds 25% of approved company setup, foundation, construction and other initial CAPEX costs.
- The manager funds 25% of approved operating costs attributable to each production cycle.
- The manager's actual payments are recorded against the manager's partner capital account. Other partners fund the remaining 75% according to their agreed funding arrangement; do not infer an equal split among them.
- For a company expense paid directly by the manager, record the expense once with the manager as the direct-paying partner and the correct capital class (CAPEX for qualifying construction/equipment assets; OPEX for operating costs). The linked direct-payment transaction increases the manager's capital basis once.
- If the manager first contributes cash to the company and the company later pays the supplier, record the capital contribution and supplier payment as separate linked cash movements. Do not also record a direct partner-paid expense for the same amount.
- For shared invoices, split the funding into separately attributable partner-paid portions or record the actual capital contributions and company payment so that total funding equals the invoice exactly. Never create an automatic notional contribution without an actual payment or approved payable.
- Construction and qualifying setup assets remain CAPEX/fixed-asset records and are not charged to a cycle's operating profit. Operating costs are assigned to the relevant cycle and included in its profit calculation.
- The manager continues to receive the separately calculated 25% management allocation from positive cycle net profit. The residual profit is then allocated by the partners' actual unrepaid capital balances, including the manager's recorded contributions.

### Management share

- Default management share: 25% of positive net profit for the cycle.
- The percentage is configurable by an authorized administrator/owner and changes must be audited.
- Snapshot the applicable percentage on the cycle's profit-close record so later settings changes do not rewrite closed cycles.
- If cycle net profit is zero or negative, management share is zero.
- This is a profit-linked allocation, not a fixed salary or operating expense by default. Accounting/tax treatment must be confirmed with the company's accountant and governing agreement before posting to statutory books.

### Residual profit distribution

For a profitable cycle:
1. Determine the cycle's net profit using approved accounting results after cycle expenses and adjustments.
2. Calculate management allocation = net profit × configured management percentage.
3. Residual distributable profit = net profit − management allocation.
4. Allocate residual profit among partners using their capital percentages at cycle close.
5. Record manager's management allocation separately from the manager's own investor distribution.

### Losses and controls

- No management allocation is due on a zero-profit or loss-making cycle.
- Do not infer or hard-code the partners' legal loss-sharing arrangement from the profit formula. Loss allocation must follow the signed agreement and be configured/approved separately.
- Prevent closing/distribution if total partner capital is zero or negative, or if capital ledgers do not reconcile.
- Provide a preview, approval step, immutable close snapshot, and auditable reversal/correction workflow.
- Test scenarios: positive profit, zero profit, loss, changing contributions before close, partial capital return, direct partner-paid asset/expense, partner loan exclusion, and no double counting.

## Release acceptance criteria

- Authentication and password recovery remain functional.
- RLS and all required Supabase migrations are retained and validated. Staging now revokes direct authenticated EXECUTE on internal journal-posting and journal-reversal RPCs; the atomic purchase function can still call the posting function under its owner privileges.
- Purchase invoice and inventory/account mapping regression tests pass.
- Drive backup auto-sync, restore, and stale-version conflict protection work with the integrated app. The Apps Script uses a 32+ character Script Property token and exposes an authenticated, read-only `ping` action for testing connectivity without restoring data.
- Capital ledger and cycle profit allocation pass unit and browser tests.
- PWA manifest, favicon, Android launcher icons, Apple touch icon, and service-worker cache are updated to the user-supplied Mar3y logo.
- Production `main` and Pages settings remain unchanged until explicit release approval.
- Leaked-password protection remains a manual Auth Dashboard release gate; enable it under Authentication → Settings / Password Security after confirming the project's plan supports it.

## Finance ledger integrity follow-up — 6 December 2026

The Release Candidate now includes the following focused safeguards:

- Customer and supplier statements are generated from one shared ledger-row builder. The opening balance is shown first, followed by dated invoices and on-account receipts/payments in ascending date order. On the same date, the invoice row precedes its settlement rows.
- Positive opening balances appear on the debit/amount-due side; negative opening balances appear on the credit/advance side. A zero opening balance is omitted from the statement.
- The statement's running final balance is displayed and is regression-tested against the corresponding customer/supplier balance calculation.
- A party receipt/payment is rejected if its party type is unsupported, its customer/supplier does not exist, or its date is not a real calendar date. Rejection occurs before any party or cash/bank/partner-linked record is committed.
- Party receipts/payments remain on-account movements against the party balance; they are not allocated to a specific invoice. Amounts exceeding the current due balance continue to create a negative party balance, which the management balance sheet classifies as a customer advance liability or supplier advance asset. This is not a formal invoice-allocation workflow.
- Purchase invoice settlement amounts below zero are now rejected instead of being silently coerced to zero. Amounts above the invoice total remain rejected; supplier advances must be recorded as separate party payments.

### Inventory chronology limitation retained deliberately

The MWAC engine orders inventory movements by transaction date, then by a stored timestamp where one exists. For same-date movements with no timestamp, it uses a deterministic inbound-before-outbound tie-break. Most legacy purchase, daily-consumption and adjustment movements contain a date but no event time, so this tie-break is not proof of the actual intraday sequence. Do not interpret same-day MWAC ordering as timestamp-level chronology. A future operational decision is required before introducing an event-time field or changing this convention; no historical stock movements are rewritten by this follow-up.

These changes do not implement invoice-level payment allocation, formal COGS, or any unapproved accounting policy. Current management reports retain their existing non-statutory limitations.
