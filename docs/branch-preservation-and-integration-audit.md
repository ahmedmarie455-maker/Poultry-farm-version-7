# V7 branch preservation and integration audit

Audit date: 2026-12-08
Repository: ahmedmarie455-maker/Poultry-farm-version-7
Integration branch: `integration/v7-mainline-merge-candidate`

## Preservation guarantee

Before further integration work, independent archive branches were created from every branch present in the repository. Each archive branch was compared with its source branch and returned an identical commit graph (0 ahead / 0 behind). No original branch was force-updated, deleted, or rebased.

| Original branch | Exact tip at audit | Preservation branch |
|---|---|---|
| `main` | `1106dc7a351c476481964ef116d660615eb5e302` | `archive/2026-12-08/main` |
| `release/final-integration` | `0294463eb859b23a6fb43a51f2f8ec4476949f5e` | `archive/2026-12-08/release--final-integration` |
| `integration/v7-mainline-merge-candidate` | `a05ad3d9e562857cb2d314b3c29f13fbd46eade4` | `archive/2026-12-08/integration--v7-mainline-merge-candidate` |
| `integration/mainline-preflight` | `b2a5b88a8af79551833fcfa2bba7f077ee78a722` | `archive/2026-12-08/integration--mainline-preflight` |
| `feature/local-first-drive-backup` | `6df32518ece94780ffe1916694ddef93a104527e` | `archive/2026-12-08/feature--local-first-drive-backup` |
| `feature/purchases-cloud-ui` | `bf29871c8e771bd1cffbbf9cdc2600b8c80a98dc` | `archive/2026-12-08/feature--purchases-cloud-ui` |
| `feature/supabase-auth-integration` | `3af97037e8232aee54ef8d0ba921c651bf1ae1d3` | `archive/2026-12-08/feature--supabase-auth-integration` |
| `test/staging-browser-smoke` | `163ee7b5c74a4eb3e7981004a5b6f9edc2f22cfd` | `archive/2026-12-08/test--staging-browser-smoke` |

These archive branches are recovery references, not replacements for the working branches. Keep both the original branches and archive branches until the final release is accepted.

## Integration ancestry and PR state

- The integration candidate is a two-parent merge with `main` and `release/final-integration` as its parents.
- The candidate contains the complete release branch history: it is 11 commits ahead of the release branch, with no release-only commits missing.
- The original `main` history is preserved as the other integration parent; the candidate is not a force-push or rewrite of `main`.
- PR #7 remains the single Draft mainline integration PR, targeting `main`.
- PR #5 remains Open/Draft/Unmerged and unchanged, targeting `test/staging-browser-smoke`.
- PR #6 remains Closed/Unmerged. Its one-commit preflight-only placeholder is superseded by the full validation workflow in PR #7.

## Review of feature-branch-only commits

### `feature/supabase-auth-integration`

The branch has zero commits ahead of the integration candidate. Its history is already an ancestor of the candidate; no cherry-pick or merge is needed.

### `test/staging-browser-smoke`

The branch has zero commits ahead of the integration candidate. Its history is already included.

### `feature/purchases-cloud-ui`

This branch has two commits not in the candidate's ancestry, touching the validation workflow, browser-smoke documentation, Playwright configuration, and browser test.

The candidate contains the same Playwright configuration. The candidate's browser test retains the older test's assertions and adds the Finance QA matrix (including the current selected QA scenarios); its browser-smoke documentation is the later and more complete release/Staging record. The current workflow also has the needed release and mainline-integration push triggers. Importing the old branch files wholesale would replace newer validation and documentation with older versions. Preserve the branch; do not merge its old files over the candidate.

### `feature/local-first-drive-backup`

This branch has five commits not in the candidate's ancestry and changes the old Apps Script source/setup guide and an earlier `index.html`.

A declaration-level audit found no top-level function/variable/class declarations in the old feature-branch `index.html` that are absent from the integration candidate. The candidate contains later application work, including the current Auth recovery flow, Staging-only Cloud Purchases UI, and newer Finance behavior. Do not copy the old whole `index.html` over the candidate.

The old feature-branch Apps Script source embeds a placeholder token constant and tells the operator to create a new deployment. The candidate version instead reads the secret from Script Properties, enforces a 32-character minimum, and implements the authenticated `ping` contract used by the current ERP. Do not replace the candidate version with the older feature-branch version.

A separate audit finding remains in the current candidate Apps Script revision guard: a missing, zero, or non-numeric incoming `_lastSavedAt` can bypass stale-revision rejection when a cloud revision already exists. The correct next action is a reviewed fail-closed correction and a live conflict test. The existing deployed Apps Script URL, token, source, and deployment remain untouched until explicitly authorized.

## Current candidate validation baseline

On candidate SHA `a05ad3d9e562857cb2d314b3c29f13fbd46eade4`:
- Push workflow run #833 passed.
- Pull-request workflow run #834 passed.
- The workflows include JavaScript/Auth safeguards, migration-file tracking, Node/Supabase/migration-planner tests, authenticated read-only Staging browser smoke, and artifact upload.

This audit-document commit triggers fresh validation. Do not treat #833/#834 as validation of any later commit; confirm the new runs on the updated branch head.

## Release controls still in force

- Keep PR #7 Draft until the outstanding release acceptance gates are completed.
- Do not merge or publish to GitHub Pages until the actual Pages source/URL and PWA cutover are reviewed.
- Do not change Supabase Production schema, data, Auth, RLS, or settings. Reconcile the 17 Staging-only migration records, take and verify a restorable backup, and rehearse the reviewed migration sequence before any Production cutover.
- Do not create live Staging purchase invoices without approved company test data and explicit authorization.
- Complete live Google Drive upload, second-device restore, and stale-revision conflict acceptance.
- Complete live Staging password-recovery email/link/password/sign-in acceptance.
- Resolve or formally accept the Staging Free-plan Leaked Password Protection limitation; do not upgrade the plan without cost approval.
- Obtain accounting sign-off for shared overhead, feed/chick/WIP valuation, COGS, mortality, depreciation, and loss allocation. Pending cycle-close snapshots are not approvals or payments.
- Preserve the existing Apps Script URL, token, source, and deployment; no token or project secret is stored in this repository.


## PWA and retained path audit

The root `index.html` is the current canonical candidate tested by the CI browser smoke. The workflow opens `/?backend=staging` from a local web server; this exercises the root app configured to use the Staging backend, not the separate `/staging/` directory.

The retained path copies are not equivalent release artifacts:

- Root `index.html`: contains the current Supabase/Auth flow, Staging-only Cloud Purchases UI, password-recovery callback, and the later V7.21 finance functions. It uses the root manifest and service-worker cache `mar3y-erp-v25`.
- `staging/index.html`: this initial audit found it was an older snapshot. That issue was corrected in the integration branch: it now mirrors the current root app, manifest, four runtime JS modules, and current logo/icon assets byte-for-byte. Its service worker remains deliberately separate (`mar3y-staging-erp-v2`) and only clears cache keys in the `mar3y-staging-erp-*` namespace.
- `preview/index.html`: an older local-first/offline application snapshot. It does not contain the current Supabase integration, Auth recovery, or Cloud Purchases UI. Keep it only as a legacy preview until its intended use is confirmed; do not use it as the V7 release app.

The live GitHub Pages URLs could not be verified through the available read-only page retrieval, and the repository metadata returned here does not expose the Pages publishing source. Therefore this audit does not claim which of these paths is currently published. Before cutover, verify the actual Pages source and public routes, then either refresh and test the isolated `/staging/` PWA from the approved current source or explicitly retire it. Keep the production root, Staging route, and legacy preview clearly separated; never copy root service-worker cache names across scopes without checking the impact on installed devices.


## Staging PWA synchronization completed

Implementation commit: `82cee3d1f48ca16d2d06b5a2670f816430e58b59`
Test-correction commit: `c8dd88bd8606e368d43a17d2a571d28c6ee70efb`

- `staging/index.html`, `staging/manifest.webmanifest`, the four runtime modules under `staging/js/`, and all current logo/icon assets mirror the root candidate byte-for-byte.
- `staging/sw.js` has a separate cache namespace, `mar3y-staging-erp-v2`; activation removes only prior `mar3y-staging-erp-*` caches and never touches the Production cache.
- The authenticated browser smoke now visits `/staging/?backend=staging`, verifies the Staging title/banner and Staging service-worker scope, loads the Cloud Purchases workspace, runs the 53 selected internal Finance QA scenarios, and asserts no Supabase REST writes or page errors.
- New Node tests enforce the file parity and cache namespace boundaries.
- Exact-head CI on `c8dd88bd8606e368d43a17d2a571d28c6ee70efb`: Push #841 and PR #842 both passed. The log confirms 92/92 Node tests (0 failures, 0 skipped) and 2/2 Chromium browser tests passed. The authenticated owner journey requested `/staging/` and completed successfully; it remained read-only.
- `preview/` remains untouched as a legacy offline snapshot and is not part of the current V7 release app.

This resolves repository file parity and automated Staging-path acceptance. It does not prove which URL GitHub Pages currently publishes, the installed mobile PWA cache/icon state, or live Production cutover. Pages source/public URL and device acceptance remain separate release gates.


## Security plan decision — Leaked Password Protection

Decision recorded: 8 December 2026.

The project owner explicitly chooses to keep the current Supabase Free plan and not upgrade solely to enable Supabase Leaked Password Protection. This is an accepted limitation for the current V7 release candidate, not an unresolved upgrade task.

- Do not upgrade the Supabase organization/project plan for this feature.
- Do not change Production or Staging Auth configuration to pursue this feature.
- Keep the existing Auth, RLS, authorization checks, password-recovery flow, and application password rules in place.
- Record the limitation in the release risk register and user-facing security notes: Supabase's breached/leaked-password screening is unavailable under the current plan.
- This acceptance does not waive other security controls or acceptance tests. It is not evidence that leaked-password screening is enabled.

## Backup revision guard — correction proposal only

The current Apps Script source still has a fail-open edge case: when a cloud revision already exists, a missing, zero, negative, or non-finite incoming `_lastSavedAt` can evade the current stale comparison and be accepted. The repository's existing test only covers a valid older positive revision.

The safe correction should reject a backup request before Drive file creation when:
1. The incoming revision is not a finite positive safe integer.
2. A current revision exists and the incoming revision is lower than it.
3. The request is otherwise malformed.

The conflict response should preserve the existing contract (`ok:false`, `conflict:true`, `error:"STALE_BACKUP"`, `latestRevision`, `incomingRevision`) so the app can keep its current conflict UI. Do not silently substitute server time for a missing client revision: that would disguise a malformed or stale client snapshot as new data.

This is a reviewed proposal only. `google-apps-script/Code.gs`, the live Apps Script project, deployment, URL, token, and Script Properties have not been changed. Before implementation, the owner must explicitly authorize a source/deployment change and arrange a controlled backup/restore/conflict test. Until then, keep the risk visible and do not claim stale-conflict protection is complete.

## Remaining release gates (revised)

- Leaked Password Protection is formally accepted as unavailable under the current Free plan; no upgrade is required or planned.
- Complete live Google Drive upload, second-device restore, and stale-revision conflict acceptance after an authorized correction.
- Complete live Staging password-recovery email/link/password/sign-in acceptance.
- Complete Staging purchase acceptance using approved test data and explicit authorization.
- Obtain accounting policy sign-off for shared overhead, feed/chick/WIP valuation, COGS, mortality, depreciation, and loss allocation.
- Reconcile Staging and Production migration histories, verify a restorable Production backup, and rehearse the reviewed migration sequence before any Production change.
- Verify the actual GitHub Pages publishing source, public routes, and installed mobile PWA before release cutover.
