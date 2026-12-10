# OMS audit — December 2026

An audit of the Zaki OMS (`iahmed30004000-wq/zaki-ai-OSM`) at commit `7af334d` (`main`, 2026-12-10): product logic, backend, frontend, security and performance. **It changes no application code**: this folder is the whole deliverable, and another session implements the plan step by step.

When this folder was first committed `main` stood at `3fef20a`; the one commit in between (#691, the team performance table) touches no file that a finding or a fix step cites (two appendices of the map name `PerformanceScreen.tsx`, which it changed: the map describes that screen as it stood at `7af334d`). While the report's pull request was open `main` received two more: #693 (three review subagents under `.claude/agents/` and one new rule in `AGENTS.md`, to run them before every PR and before every merge) and #692 (the performance board in five parts — `PerformanceScreen.tsx` again, and the team table). #693 adds that one line to `AGENTS.md` — a file these pages quote — and changes none of the passages they quote; #692 touches no file that a finding or a fix step cites. Whoever implements a step of the plan follows the new rule like every other rule of `AGENTS.md`. `main` keeps moving after that — the fix steps themselves land on it — so a line number in these pages is read against `7af334d`, the commit that was audited, not against `main`.

| File | What it is |
|---|---|
| [04-summary-ar.md](04-summary-ar.md) | **ابدأ من هنا** — ملخّص قصير للمالك: كم ثغرة، أخطر عشر، وترتيب التصليح |
| [03-decisions-for-ahmad.md](03-decisions-for-ahmad.md) | ما يحتاج كلمة المالك فقط: 7 فحوصات على الموقع الحي، 46 قراراً يوقف خطوة، 58 سؤال سياسة — كل واحد مع خياراته |
| [00-map.md](00-map.md) | The map: every screen, tab, card, field, button, dialog and menu at 1280 px and 390 px, the API door behind each, what could not be reached and why. Detail per area in [map/](map/) (12 appendices) |
| [01-findings.md](01-findings.md) | The 136 findings (A-001 … A-136): method, severity scale, index. Full text — where, what happens, what should happen, steps, proof, who is hurt — per area in [findings/](findings/) (11 files; split because GitHub does not render a Markdown file above about 400 KB) |
| [02-fix-plan.md](02-fix-plan.md) | The fix plan: 50 steps (F-01 … F-50), one PR each, the most dangerous first; per step the rule, the code change, the tests that fail before and pass after, what could break, the existing tests that protect it, and a DEFINITION OF DONE ready to paste |
| [proofs/](proofs/README.md) | The evidence: 117 pages — failing tests (as text, not run by CI), runtime scripts with their outputs, press-pass summaries, screenshots |

## The gates this report was held to

- **Every screen and tab of the map was opened at both widths.** What the walk could not see — and why — is §3 of [00-map.md](00-map.md) (services that may not be called from here: Meta, couriers, WhatsApp, Telegram, any AI model; screens seen only in their empty state; production itself).
- **Every finding has file:line and reproducible steps or a failing test.** 22 were reproduced in the running local app, 70 have a failing test, 44 are code reads that a second reader re-read independently. Leads that could not be proved were dropped, and what was checked and held is Appendix A of [01-findings.md](01-findings.md).
- **The hole of order SY1-2026-2283 is A-001**, with its full fix as step F-01 (and its neighbours A-002 … A-004 in F-01 / F-02).
- **Every fix step says what could break and which existing tests protect it.**
- **Read-only on everything live.** Nothing of crm.zakiai.io, Coolify, the production database, Meta, couriers or WhatsApp was called, read or written. All data is invented, with one exception the owner asked for by name: the number of the order he reported (SY1-2026-2283), which is the name of A-001 and says nothing of its customer. Phone-shaped numbers written in these pages are zero-padded placeholders, and the numbers the scripts build for themselves are invented too; no secret is written here.
- **Business decisions are not taken here**: they are listed, with their options, in [03-decisions-for-ahmad.md](03-decisions-for-ahmad.md).

## Reviewed before the merge

The repository's three review subagents (`code-reviewer`, `security-auditor`, `performance-engineer` — the rule #693 added to `AGENTS.md`) read this folder before it was merged, in two rounds. The first found one blocker — a wrong path for the manual backup command in step F-03 and check C-1 — and a list of should-fix notes: the paging of F-07, the hung endpoint and the due read in F-40, the limit on the image route in F-44, the last cost and the assistant's cache key in F-48, the coalesced event in F-49, and the caution about `AUDIT_BASE` in [proofs/README.md](proofs/README.md). The second read those changes and found three more blockers in them: a sentence of this page about #693, and two in step F-07 — a cursor kept between runs needs no migration, and the step could not be followed with its own two proofs as they stood. All of it is worked into these pages. Nothing in the 136 findings changed but wording: two titles (A-023, A-125) and one figure in the text of A-120.

## Addendum — two existing tests that fail by timing

Added after the report was closed, and counted in none of its numbers. The report's own pull request — files under `docs/` only — went red at the step «Tests» on its first CI run, on a test of the rules editor it does not touch; the second attempt of the same commit passed. The cause was followed to the end: two existing tests assert what a React effect does without waiting for it, so each fails about one to two times in a hundred, and one of them has turned `main` red five times in five days. The product is right in both cases.

| Where | What |
|---|---|
| [Appendix C of 01-findings.md](01-findings.md#appendix-c) | the defect — where, why, the measurements, who is hurt. Outside the 136 findings: it has no A-number |
| [Step F-00 of 02-fix-plan.md](02-fix-plan.md#f-00) | the fix — a wait added in each of two test files, before F-01. Outside the 50 steps |
| [proofs/ci/](proofs/README.md#addendum--ci) | 4 pages: the CI history of the last 200 runs, the two measurements, and the two real cases run 200 times in a row as they are and with the fix |
