# Resume Mar3y ERP V7 work

Copy this prompt into a new ChatGPT conversation:

"Continue work on Mar3y Poultry Farm ERP V7 from the canonical GitHub repository:
https://github.com/ahmedmarie455-maker/Poultry-farm-version-7

First read:
- docs/PROJECT-HANDOFF.md
- docs/RESUME-PROMPT.md

Then verify the current GitHub state yourself (main SHA, active work branch, open PRs, latest CI and deployment evidence). Do not rely on old chat memory or assume the handoff is still current.

Live Personal Farm app:
https://ahmedmarie455-maker.github.io/Poultry-farm-version-7/

Current isolated demo branch:
`demo/interactive-farm-cycle`

Current task: continue building a public, interactive, fictitious poultry-cycle demo that uses the real ERP UI/data model but is hosted on a completely different origin from the live app. Do not put it in a /demo subfolder on the live GitHub Pages origin, because Local Storage is shared across paths on the same origin. No demo files or public deployment have been created yet.

Non-negotiable boundaries:
- Live app stays Local Storage-first.
- Existing Google Drive backup/restore via Apps Script remains the backup path.
- Supabase production sync, multi-user features, and heavy backend expansion remain frozen.
- Never modify live main as part of demo work.
- Do not create paid hosting or add a hosting provider without checking cost/access and getting approval.
- Do not connect the demo to real Apps Script/Drive endpoints or use real data/secrets.
- Do not force-push or rebase preserved branches.
- Verify code schemas before seeding; never guess transaction object shapes.
- Do not claim tests/deployment passed without actual evidence.

Proceed autonomously with safe, reversible development steps. Before coding, inspect current branch/commit and relevant transaction, cycle, sales, expense, and profit-allocation implementations. Update docs/PROJECT-HANDOFF.md and this prompt at every major checkpoint with exact SHAs and evidence. Keep the response concise and end each response with a short copyable handoff for a future chat."
