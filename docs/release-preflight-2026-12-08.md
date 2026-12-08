# V7 integration preflight — 8 December 2026

**Branch:** `integration/v7-mainline-merge-candidate`  
**Preflight source commit:** `24fabc12c96deb8fa5acdf5bdf930dbf04c3cc10`  
**PR:** [#7](https://github.com/ahmedmarie455-maker/Poultry-farm-version-7/pull/7) — Draft / Open / Unmerged  
**Scope:** read-only CI, Supabase schema/ledger, security, backup, recovery and accounting review. No Production database/Auth/Pages change, no Apps Script deployment change, and no company transaction was created.

## 1. Exact-head CI

Both workflows completed successfully on the exact source commit:

- Push CI #847: https://github.com/ahmedmarie455-maker/Poultry-farm-version-7/actions/runs/48067867110
- PR CI #848: https://github.com/ahmedmarie455-maker/Poultry-farm-version-7/actions/runs/48067881560

Each run reports:
- 92/92 Node tests passed; 0 failed; 0 skipped.
- Migration tracking check passed for all 26 repository migration files.
- JavaScript/Auth safeguard validation passed.
- Chromium Staging smoke: 2/2 passed, including the authenticated owner read-only journey under `/staging/`.
- No page errors or Supabase REST write requests were observed by the browser test.

The workflow's artifact-upload step ran, but Playwright produced no files at the configured `test-results/` or `playwright-report/` paths on these successful runs; the upload action reported "No files were found" and ignored the condition. Therefore no browser artifact archive was actually uploaded. This does not change the passing test result, but the workflow wording should not imply an artifact was retained.

## 2. Branch and PR safety

PR #7 remains Draft/Open/Unmerged, with base `main` at `1106dc7a351c476481964ef116d660615eb5e302` and head `integration/v7-mainline-merge-candidate` at `24fabc12c96deb8fa5acdf5bdf930dbf04c3cc10` during this preflight.

The original branches and the dated `archive/2026-12-08/` preservation refs remain present. No branch deletion, force update, rebase, or merge was performed. The known `main` and `release/final-integration` tips remain unchanged.

## 3. Supabase ledger and schema comparison

Connected projects:
- Production: `blhdqgzewggpubfxycwj` — ACTIVE_HEALTHY, PostgreSQL 17.12.
- Staging: `kdzuqqxrykbugpovvbgj` — ACTIVE_HEALTHY, PostgreSQL 17.12.

Migration ledgers:
- Production: 9 applied entries.
- Staging: 26 applied entries.
- Candidate repository: 26 tracked migration files.
- Difference: 17 migration versions exist in Staging/repository but are not recorded as applied in Production.

The live public-schema comparison confirms this is also a physical schema difference, not merely a ledger-label discrepancy:
- Production: 19 public base tables.
- Staging: 21 public base tables.
- Staging-only tables: `purchase_invoices`, `purchase_invoice_lines`.
- Staging-only column: `inventory_items.inventory_account_key`.

The Production purchase tables do not exist. Do not assume that the 17 pending migration records can be blindly applied or that Production is empty. Read-only counts confirm Production currently contains 1 production cycle, 37 accounts and 1 accounting period. Staging contains 0 cycles, 37 accounts, 1 accounting period and 0 purchase invoices.

All reported public tables in the two environments have RLS enabled. The full column/constraint/policy diff, data compatibility review, backup proof and rehearsal are still required before a Production migration plan can be approved.

### Production SECURITY DEFINER inventory

A live read-only query confirms three authenticated-executable SECURITY DEFINER functions remain in Production:
- `public.create_organization(text,text)`
- `public.post_journal_entry(uuid)`
- `public.reverse_journal_entry(uuid,date,text)`

They are not executable by `anon`; however, they remain callable by `authenticated` and use the older `search_path=pg_catalog, public, auth, pg_temp`. Staging revokes authenticated execution on these three functions and instead exposes two intended, finance-role-checked command RPCs:
- `create_purchase_invoice(jsonb)`
- `set_inventory_item_account_mapping(uuid,uuid,text)`

The two Staging SECURITY DEFINER warnings are intentional API boundaries and must be assessed by their internal authorization checks, not silenced blindly. Production hardening is among the pending migration effects and must be rehearsed against the existing Production data.

Supabase Issues currently report the accepted Leaked Password Protection warning in both environments. The owner has chosen to remain on the Free plan; this is an accepted limitation. Do not upgrade the plan or change Auth settings for this finding.

## 4. Google Drive backup revision guard

The deployed Apps Script has not been changed. Repository source inspection confirms the endpoint still:
- coerces `_lastSavedAt` using `Number(value || 0)`;
- only rejects stale data when both current and incoming revisions are truthy;
- creates the Drive folder before checking the revision;
- substitutes server time when the incoming revision is missing/zero.

Therefore an authenticated request with a missing, zero or malformed revision can bypass the stale check and create a new backup. Existing Node tests cover a lower positive revision, retention, restore and ping, but do not cover malformed revision rejection.

The normal application path assigns `_lastSavedAt` during normalization and compares local/remote revisions before restore. That is not a server-side security boundary: a caller with the backup token can still send a malformed revision directly. A true fail-closed fix requires a controlled Apps Script source update and deployment plus the test matrix in `docs/backup-revision-guard-remediation.md`.

**No Apps Script source, deployed project, URL, token, Script Properties or deployment was modified.** Live upload/restore/stale-revision acceptance remains open until the required source/deployment authorization and controlled test are completed.

## 5. Password recovery

Static review and regression tests confirm:
- reset redirect preserves the current path and query string, including `?backend=staging`;
- the Supabase client enables `detectSessionInUrl`;
- only the `PASSWORD_RECOVERY` event opens the reset modal;
- the new password and confirmation are validated before update;
- the recovery session is cleared only after a successful password update;
- failed updates keep the form retryable;
- forgot-password success messaging does not disclose whether an email exists.

The regression suite is static/contract coverage, not proof of a delivered email or a working one-time link. The live Staging email → link → password update → fresh sign-in acceptance remains outstanding. It requires an operator with access to the test mailbox; no recovery email was triggered in this preflight.

## 6. Accounting-policy review

Confirmed implementation rules:
- Cycle link is optional for company-wide/pre-opening/equipment transactions.
- CAPEX is excluded from operational cycle profit; pre-opening OPEX remains whole-farm expense and is not silently charged to the first cycle.
- In-period unlinked non-CAPEX OPEX is treated as unallocated overhead and blocks cycle close until assigned/split without changing total cost.
- Partner-paid company costs/assets/deposits are capital contributions recorded once; genuine partner loans remain liabilities.
- Default management allocation is 25% of positive cycle net profit, configurable and snapshotted.
- Remaining profit is allocated by positive, unrepaid partner capital at cycle close, not fixed ownership/profit-share percentages.
- Loss sharing is not inferred; pending profit snapshots are not approvals, payables, GL postings or payments.

The active close-preview and snapshot call sites use `PartnerAllocationEngine.calculateByCapital`. The engine still exports a legacy `calculate` function accepting explicit `profitSharePct`; no active close call site was found in the current app shell, but this legacy API should be isolated/deprecated before treating the module as an unambiguous single-policy interface.

Still not approved/accounting-ready:
- shared overhead allocation basis;
- chick/feed/medicine WIP valuation and cost layers;
- formal COGS release from WIP;
- mortality valuation and accounting;
- depreciation method/useful lives/start dates/residual values;
- legal loss-sharing arrangement;
- accountant/tax treatment and contractual nature of management compensation.

Do not implement guessed formulas or post statutory journal entries for these items. The management P&L remains an estimate until those policies are approved.

## 7. Safe Production cutover sequence

Production remains untouched. A future cutover requires all of the following in order:

1. Freeze and record the exact candidate commit and confirm all original/archive refs are preserved.
2. Obtain a fresh Production backup through the approved owner-operated process; verify the backup is restorable, not merely that a backup job returned success.
3. Export a schema-only and data-aware preflight from Production and Staging. Reconcile all 17 migration versions, object definitions, grants, RLS policies, triggers, functions, indexes, constraints and existing row dependencies. Explain the existing Production cycle/accounting data.
4. Rehearse the exact ordered migrations against a representative isolated database copy with Production-like data. Record before/after schema checksums, row counts, constraints, RPC privilege matrix, rollback/restore plan and application compatibility.
5. Do not use a blind `supabase db push`. Apply only reviewed, ordered migrations after reconciliation and explicit release approval.
6. Deploy the app only after the database cutover is verified. Keep Production Cloud Purchases behind its explicit feature/environment guard until a separate Production acceptance decision.
7. Run read-only post-cutover checks first: Auth sign-in/recovery, RLS role matrix, cycle/ledger read integrity, account mapping, inventory reads, backup health and PWA/service-worker update.
8. Only then run separately approved controlled financial write acceptance with approved test data and reconciliation evidence.
9. Keep a rollback decision owner, maintenance window, last-known-good app SHA, database restore point and stop conditions documented before execution.

## 8. Open acceptance gates

- [ ] Correct and test the Apps Script stale-revision guard; requires explicit source/deployment authorization. Keep existing URL/token unless separately approved.
- [ ] Live Google Drive upload, second-device restore and stale/invalid revision rejection.
- [ ] Live Staging password recovery email/link/reset/fresh sign-in.
- [ ] Approved Staging test master data and explicit authorization before any real invoice test; current browser CI is read-only.
- [ ] Accounting approval for overhead, WIP/valuation, COGS, mortality, depreciation, loss-sharing and management-compensation treatment.
- [ ] Full Production schema/data/ledger/grant reconciliation and verified restorable backup.
- [ ] Representative migration rehearsal and rollback rehearsal.
- [ ] Production cutover and GitHub Pages publication approval.
- [ ] Real-device PWA acceptance after publication.

## 9. Explicitly unchanged

- No Production SQL, migration, Auth, RLS, row data or settings changes.
- No Supabase plan upgrade or Leaked Password Protection change.
- No Apps Script source/deployment/URL/token/Script Properties changes.
- No Staging purchase invoice or company transaction created.
- No GitHub Pages publication or PR merge.
- No accounting policy was invented or newly approved.
