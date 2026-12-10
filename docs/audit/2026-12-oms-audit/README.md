# OMS audit — December 2026

An audit of the Zaki OMS (`iahmed30004000-wq/zaki-ai-OSM`) at commit `7af334d` (`main`, 2026-12-10): product logic, backend, frontend, security and performance. **It changes no application code**: this folder is the whole deliverable, and another session implements the plan step by step.

When this folder was committed `main` stood at `3fef20a`; the one commit in between (#691, the team performance table) touches none of the files this report cites.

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
- **Read-only on everything live.** Nothing of crm.zakiai.io, Coolify, the production database, Meta, couriers or WhatsApp was called, read or written. All data is invented; phone-shaped numbers in these pages are zero-padded placeholders; no secret is written here.
- **Business decisions are not taken here**: they are listed, with their options, in [03-decisions-for-ahmad.md](03-decisions-for-ahmad.md).
