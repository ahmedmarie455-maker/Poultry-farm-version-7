# Mar3y Poultry Farm ERP V7 — Project Handoff

Last verified: 2026-12-09 (UTC)

## Canonical repository
- Repository: https://github.com/ahmedmarie455-maker/Poultry-farm-version-7
- Live Personal Farm app (GitHub Pages): https://ahmedmarie455-maker.github.io/Poultry-farm-version-7/
- Live source branch: `main`
- Verified live-source commit: `44f1bfb050aba00af1513f3b9d517d5e309d949c`
- Current demo work branch: `demo/interactive-farm-cycle`
- Demo branch starting commit: `44f1bfb050aba00af1513f3b9d517d5e309d949c`

## Product boundaries — do not change without explicit discussion
- Personal Farm daily operation is Local Storage-first.
- Google Drive backup/restore uses the existing Google Apps Script path.
- Supabase production sync, multi-user operation, and backend expansion remain frozen.
- Do not introduce a heavy backend, new paid hosting, or a new provider without checking cost, access, and approval.
- Never put a demo under `/demo/` on the live GitHub Pages origin: browser Local Storage is origin-scoped, not path-scoped, so it could collide with the live app's data.
- Do not change the live app's `main` branch as part of demo work.
- No force-push or rebase of preserved/original branches.
- Do not claim a deploy, test, or live check succeeded unless actually verified.

## Confirmed live app / PWA status
- GitHub Pages configured from `main` at repository root.
- Android PWA launcher icon fix merged to `main` in commit `44f1bfb050aba00af1513f3b9d517d5e309d949c`.
- User confirmed the installed Android PWA icon displays correctly.
- CI run `48374995482` passed on that commit; six Playwright tests passed, including local-mode/offline regression coverage.
- This CI result does not prove a live Google Drive backup/restore session or a full manual end-to-end farm cycle.

## Demo goal and safety requirement
Build a real, interactive copy of the ERP populated with fictitious poultry-cycle data so the user can inspect dashboards, purchases, medicines/feed, operating expenses, mortality/feed logs, sales, collection, cycle close, profit and partner allocation.
- Demo must run on a completely different origin from the live app.
- Demo must not call the user's real Apps Script / Drive backup endpoints.
- Demo must contain no real credentials, secrets, or operational data.
- Use the existing app's real data model and transaction helpers; inspect code before seeding. Do not guess object schemas.
- Intended sample scale discussed: 1,000 chicks. Use the configured management-fee/profit-share policy only after verifying the current implementation.
- A public URL is acceptable only when the origin isolation is verified.

## Current demo work status
- Branch `demo/interactive-farm-cycle` exists and currently starts from the verified live `main` commit above.
- No demo application files, seed data, hosting setup, or public demo deployment have been created yet.
- Critical blocker: a subfolder on the same GitHub Pages hostname is NOT isolated from live Local Storage.
- Next task: inspect current app transaction/schema helpers and available hosting options; identify a safe different-origin deployment path without creating paid services or modifying the live site. Then implement and test isolated demo.

## Resume protocol
At the start of every new work session:
1. Read this file and `docs/RESUME-PROMPT.md`.
2. Query GitHub for current `main`, active work branch, PRs, and latest CI; treat this file as a handoff, not a substitute for live verification.
3. Confirm the intended branch and working tree before writing.
4. Preserve all product boundaries above.
5. Update this file and the resume prompt at major checkpoints, recording exact commit SHAs and test/deploy evidence.

## Key references
- Live app: https://ahmedmarie455-maker.github.io/Poultry-farm-version-7/
- Repository: https://github.com/ahmedmarie455-maker/Poultry-farm-version-7
- Demo branch: https://github.com/ahmedmarie455-maker/Poultry-farm-version-7/tree/demo%2Finteractive-farm-cycle
- Release scope: docs/personal-farm-edition-release-scope.md
- Live acceptance runbook: docs/personal-farm-live-acceptance-runbook.md
- Release checklist: docs/release-acceptance-checklist.md
- Profit allocation policy: docs/final-integration-and-profit-allocation-policy.md
