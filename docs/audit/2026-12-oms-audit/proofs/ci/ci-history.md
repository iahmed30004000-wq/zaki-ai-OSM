# The repository's CI over its last 200 runs

Read on 2026-12-10 from the GitHub Actions API of this repository (workflow `ci.yml`, job `check`): the list of runs and, for every red run, the step that failed and the «FAIL» blocks of its log. **Read-only**: the audit started, re-ran, cancelled and changed nothing there.

It was read because this report's own pull request — which adds files under `docs/` and nothing else — went red at the step «Tests» on its first run (run `48584150120`, attempt 1: `the-save-bar-and-versions.test.tsx`:218), and the second attempt of the same commit passed. The question was whether the report had broken something. It had not: what was found is [Appendix C of 01-findings.md](../../01-findings.md#appendix-c), and its fix is step [F-00](../../02-fix-plan.md#f-00).

## The window

200 runs, from 2026-12-05 03:24 UTC to 2026-12-10 15:53 UTC.

| Event | Runs | Green | Red | Still running when read |
|---|---|---|---|---|
| pull request | 138 | 104 | 34 (33 at «Tests», 1 at «Typecheck») | 0 |
| push to `main` | 62 | 54 | 7 (all at «Tests») | 1 |

A red run on a pull request is usually the work in progress and says nothing about the suite. A red run on `main` is another matter, and all 7 were read.

## The 7 red runs on `main`

Each failed on ONE test file. The pull request of each commit had finished green (read from the check run of its head), and none of the 7 commits had touched the failing test or the screen it draws (`git show --stat`).

| Run | Tests ran (UTC) | Commit | Its PR | Failed at | What it printed |
|---|---|---|---|---|---|
| `47578405961` | 12-05 22:46 → 23:03 | `e585a62` | #648 — green | `a-copy-button-sits-beside-every-order-number.test.tsx`:164 | `expected 2 to be 1` |
| `47581384985` | 12-05 23:19 → 23:36 | `edc1710` | #649 — green | `a-copy-button-sits-beside-every-order-number.test.tsx`:164 | `expected 2 to be 1` |
| `47584463609` | 12-05 23:54 → 12-06 00:20 | `e65fbea` | #650 — green | `the-builder-authors-the-one-off.test.tsx`:115 | expected `undefined` to equal a one-off dated `2026-12-05` |
| `47599192163` | 12-06 02:41 → 02:58 | `ef5001d` | #654 — green | `a-copy-button-sits-beside-every-order-number.test.tsx`:164 | `expected 2 to be 1` |
| `47718530213` | 12-06 23:53 → 12-07 00:10 | `353bda3` | #668 — green | `the-store-day-is-the-stores-not-the-browsers.test.tsx`:65 | expected `undefined` to equal a one-off dated `2026-12-06` |
| `48099304783` | 12-08 15:59 → 16:25 | `3f0eef6` | #680 — green | `a-copy-button-sits-beside-every-order-number.test.tsx`:164 | `expected 2 to be 1` |
| `48201805509` | 12-09 01:09 → 01:26 | `b72cd64` | #683 — green | `a-copy-button-sits-beside-every-order-number.test.tsx`:164 | `expected 2 to be 1` |

So between 12-05 and 12-10 `main` showed a red mark 7 times in 62 pushes for a change that had broken nothing. The seven are of two families.

## Family 1 — a day written into the test (closed)

`the-builder-authors-the-one-off.test.tsx` and `the-store-day-is-the-stores-not-the-browsers.test.tsx` each expected the editor to save a one-off rule dated the day the test was written. A one-off for a day that has passed is refused, and that is judged against the system clock (the two repair commits say so in their own comments), so each test went red in the runs whose «Tests» step reached 00:00 UTC of the following day — and stayed red until it was repaired.

| Run | Where | Tests ran (UTC) | The day the test expected |
|---|---|---|---|
| `47584463609` | `main` | 12-05 23:54 → 12-06 00:20 | `2026-12-05` |
| `47583917518` | PR · `cc/mobile-pro-editor` | 12-06 00:08 → 00:23 | `2026-12-05` |
| `47587591603` | PR · `cc/mobile-pro-editor` | 12-06 00:29 → 00:56 | `2026-12-05` |
| `47718106354` | PR · `claude/offer-price-on-qty-change` | 12-06 23:49 → 12-07 00:05 | `2026-12-06` |
| `47718530213` | `main` | 12-06 23:53 → 12-07 00:10 | `2026-12-06` |
| `47717578477` | PR · `cc/landing-follows-menu-order` | 12-07 00:05 → 00:19 | `2026-12-06` |
| `47719926195` | PR · `claude/offer-price-on-qty-change` | 12-07 00:08 → 00:27 | `2026-12-06` |
| `47720132878` | PR · `cc/landing-follows-menu-order` | 12-07 00:10 → 00:27 | `2026-12-06` |
| `47721760346` | PR · `cc/landing-follows-menu-order` | 12-07 00:24 → 00:41 | `2026-12-06` |
| `47721790971` | PR · `cc/landing-follows-menu-order` | 12-07 00:26 → 00:51 | `2026-12-06` |

Both were repaired the same night by pinning the clock: commit `5c2dea5` (#651) for the first, `062cca0` (#671, «pin the system clock in the «بكرا» store-day test») for the second. Neither has failed since. They are listed because they are the class this audit hunted in the product — a day boundary — and because nothing stops the pattern from being written a third time: a test that names a calendar day must pin the clock in the same file.

## Family 2 — an assertion that does not wait for what an effect does (open)

Two test files; the measurements and the mechanism are on their own pages, and the two cases run 200 times in a row — as they are, and with the fix — are on [the-two-real-cases-200-times-in-a-row.md](the-two-real-cases-200-times-in-a-row.md).

**`a-copy-button-sits-beside-every-order-number.test.tsx`** — 6 red runs in the window, 5 of them on `main`. The file was written on 2026-11-03 and last changed on 2026-11-30 (`0051370`; read from the GitHub API, because the audit's clone is shallow and does not hold the file's history): nobody touched it inside the window.

| Run | Where | Tests ran (UTC) | Failed at |
|---|---|---|---|
| `47578405961` | `main` | 12-05 22:46 → 23:03 | line 164 · expected 2 to be 1 |
| `47581384985` | `main` | 12-05 23:19 → 23:36 | line 164 · expected 2 to be 1 |
| `47599192163` | `main` | 12-06 02:41 → 02:58 | line 164 · expected 2 to be 1 |
| `47963508400` | PR · `claude/call-logging-gate` | 12-08 01:38 → 02:04 | line 164 · expected 2 to be 1 (the branch had 3 other failing files of its own) |
| `48099304783` | `main` | 12-08 15:59 → 16:25 | line 164 · expected 2 to be 1 |
| `48201805509` | `main` | 12-09 01:09 → 01:26 | line 164 · expected 2 to be 1 |

Measured: [the-winback-screen-starts-a-second-read-after-its-rows-are-drawn.test.tsx](the-winback-screen-starts-a-second-read-after-its-rows-are-drawn.test.tsx.md).

**`the-save-bar-and-versions.test.tsx`** — 1 red run in the window: this report's own pull request (run `48584150120`, attempt 1, line 218 · expected `[]` to equal `['انلغى التعديل المعلّق']`); the second attempt of the same commit passed.

Measured: [the-toast-of-a-cancelled-change-is-said-a-task-after-the-banner-leaves.test.tsx](the-toast-of-a-cancelled-change-is-said-a-task-after-the-banner-leaves.test.tsx.md).

## What this page does not claim

- The 34 red runs on pull requests were not sorted into «the branch's own doing» and «timing»: only the failures of the four files above were followed.
- Other tests may share the pattern of family 2. None of them turned `main` red in this window.
