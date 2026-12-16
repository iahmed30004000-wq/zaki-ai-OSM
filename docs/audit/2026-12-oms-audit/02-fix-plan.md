# 02 — Fix plan

**50 steps (F-01 … F-50), one pull request each, the most dangerous first.** Together they close the 136 findings of [01-findings.md](01-findings.md) (full text per area in [findings/](findings/)). Nothing in this plan was implemented: the audit changed no application code.

## How to use this plan

- **One step = one branch = one PR.** Each step is sized to be merged alone: it does not need a later step to be correct, and where it builds on an earlier one the dependency is written in its table.
- **Each step ends with a «DEFINITION OF DONE» block ready to paste at the top of its PR** (AGENTS.md: «Definition of Done before any work»). Reviews check against it and nothing else; anything noticed outside it goes to `BACKLOG_P2.md`.
- **Tests that must fail before and pass after** are named per step. For most findings the failing test already exists: it was written during the audit, run from a scratch folder, and is kept as text under [proofs/](proofs/README.md) (nothing was added to `src/`). The implementer copies it into `src/` beside the code it tests, watches it fail, fixes, and watches it pass.
- **«What could break» and «Existing tests that protect it»** are per step. The existing tests are of two kinds: those the auditors named, each checked to exist at commit `7af334d`; and an automatic list — the existing test files (of the repository's 2455) that import or read the source files the step changes. Those must stay green **without being edited**, unless the step says, by name, that a test pins today's wrong behaviour and is rewritten with the fix.
- **The fixed blockers of the repository apply to every step**: CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked. A step whose *purpose* touches one of them (it is written in its table) needs the owner's yes **before** its PR is opened — the question is in [03-decisions-for-ahmad.md](03-decisions-for-ahmad.md) under the number shown (D-…); checks only the owner can run on the live system are C-….
- **Migrations**: F-34 and F-38 need one, and F-32 only if its stored key is chosen; each is additive, hand-written, with a rollback, applied with `prisma db execute` and recorded with `prisma migrate resolve --applied`. Never a reset.
- **A merge is not a deploy.** Every step is merged on green CI; the deploy is the owner's own «Redeploy».
- **Some steps** (listed below, under «The order, in words») touch paths that belong to the storefront overhaul (`src/app/s/**`, `src/app/lp/**`, `src/components/storefront|landing|landing-editor|store/**`, the `/store/*` screens, the store and landing libraries). Those parts are done on that branch or with its owner's agreement; the table of each step says which part.

<!-- ci-addendum:begin -->
**Before F-01 comes [F-00](#f-00)** — added after the report was closed ([Appendix C of 01-findings.md](01-findings.md#appendix-c)). Two existing tests fail by timing, so `check` can turn red on a change that broke nothing: it did on this report's own docs-only pull request, and 5 times on `main` in five days. F-00 steadies them. It closes none of the 136 findings and is not counted in the 50 steps; until it is merged, a red «Tests» step on one of those two files is not the step's doing — but it still blocks the merge.
<!-- ci-addendum:end -->

## The order at a glance

Severity is the worst finding the step closes. «Owner first» lists what must be answered before the PR is opened (D = a decision, C = a check on the live system; both in 03).

| Step | What it does | Closes | Worst | Money | Stock | Order creation | Migration | Owner first | After |
|---|---|---|---|---|---|---|---|---|---|
| [F-01](#f-01) | The order window never decides over an open draft | 3 | حرج | no | no | no | no | — | — |
| [F-02](#f-02) | A form belongs to one order | 2 | حرج | no | no | no | no | — | F-01 |
| [F-03](#f-03) | The nightly backup reaches the database | 1 | حرج | no | no | no | no | — | — |
| [F-04](#f-04) | «طلب سريع جديد»: one press is one order | 1 | عالي | no | no | YES | no | D-01 | — |
| [F-05](#f-05) | A refused decision looks refused | 1 | عالي | no | no | no | no | — | F-01 |
| [F-06](#f-06) | «حفظ القطع» touches the line it saved | 1 | عالي | no | protects | no | no | — | — |
| [F-07](#f-07) | The commission accrual reaches every delivered order | 1 | عالي | YES | no | no | no | D-02 · C-2 | — |
| [F-08](#f-08) | A page acts for the store it was drawn for | 1 | عالي | no | no | no | no | — | — |
| [F-09](#f-09) | A background refresh never overwrites what is being typed | 1 | عالي | no | no | no | no | — | — |
| [F-10](#f-10) | An edit of the lines re-derives what the order promises | 1 | عالي | YES | YES | no | no | D-03 | F-01, F-02 |
| [F-11](#f-11) | The staff order door: own-store products, a ruled price, no zero by omission | 3 | عالي | YES | YES | YES | no | D-04 · D-05 | — |
| [F-12](#f-12) | The walls on the doors that take an id: the store and the cost key | 5 | عالي | protects | no | no | no | D-06 · D-07 · D-08 | — |
| [F-13](#f-13) | The desk («شغلي»): her own writes do not race, and a refusal is news | 4 | عالي | no | no | no | no | — | — |
| [F-14](#f-14) | A postponed order keeps its date | 2 | عالي | no | no | no | no | D-09 · D-10 | — |
| [F-15](#f-15) | The rules editor saves only what it owns, and never over what it did not read | 5 | عالي | no | no | no | no | D-11 | — |
| [F-16](#f-16) | A batch number never comes from a row count | 1 | عالي | no | no | no | no | — | — |
| [F-17](#f-17) | A parcel's courier, fee and label change together or not at all | 4 | عالي | YES | no | no | no | D-12 | — |
| [F-18](#f-18) | A replacement raised by a transfer is on a trolley only when it is ready | 1 | عالي | YES | no | no | no | D-13 | — |
| [F-19](#f-19) | Handover and returns act on what she counted | 6 | عالي | no | protects | no | no | D-14 · D-15 | — |
| [F-20](#f-20) | A delivery or a return recorded at the desks is announced | 1 | عالي | no | no | no | no | D-16 | — |
| [F-21](#f-21) | Stock writes carry what the screen saw | 4 | عالي | no | YES | no | no | — | — |
| [F-22](#f-22) | A product that entered the books is not deleted | 1 | عالي | protects | protects | no | no | D-17 | — |
| [F-23](#f-23) | The offers form writes only what it shows | 2 | عالي | protects | no | no | no | — | — |
| [F-24](#f-24) | A file statement is re-judged when its rows are carried out | 1 | عالي | YES | no | no | no | — | — |
| [F-25](#f-25) | The commission screens say what is owed | 5 | عالي | shown figure | no | no | no | D-18 | — |
| [F-26](#f-26) | A tier commission can become payable | 1 | عالي | YES | no | no | no | D-19 | F-07 |
| [F-27](#f-27) | «قيد عكسي» undoes its owner or is refused | 1 | عالي | YES | no | no | no | D-20 | — |
| [F-28](#f-28) | An inbox reply stays with the conversation it was typed in | 3 | عالي | no | no | no | no | D-21 | — |
| [F-29](#f-29) | The Zaki Pages cart order is stood down only when the customer's own order is taken | 1 | عالي | no | no | YES | no | D-22 | — |
| [F-30](#f-30) | The bot's «clear yes» is agreement and nothing else | 2 | عالي | no | indirectly | no | no | D-23 | — |
| [F-31](#f-31) | An inbound message the database could not store is not called a duplicate | 1 | عالي | no | no | no | no | — | — |
| [F-32](#f-32) | The public doors: a withdrawn product, one order per press, the receipt's amount | 3 | عالي | no | no | YES | maybe | D-24 · D-25 · D-26 | — |
| [F-33](#f-33) | One store-day everywhere | 3 | متوسط | shown figure | no | no | no | D-27 | — |
| [F-34](#f-34) | The reports say what they measured | 3 | عالي | shown figure | no | no | YES | D-28 · D-29 · D-30 | F-33 |
| [F-35](#f-35) | A dialog with typed input is not dismissed by accident | 2 | متوسط | no | no | no | no | — | — |
| [F-36](#f-36) | What the rules engine reads | 6 | متوسط | no | no | no | no | — | — |
| [F-37](#f-37) | The daily closing reads the store's day and names the state it read | 2 | متوسط | no | no | no | no | — | F-33 |
| [F-38](#f-38) | An expense is written once, in its own currency | 2 | متوسط | YES | no | no | YES | D-31 | — |
| [F-39](#f-39) | A partial delivery counts what the customer kept | 1 | متوسط | YES | no | no | no | D-32 | — |
| [F-40](#f-40) | The intake doors' plumbing: keys, order numbers, the limiter, the worker, the stamps | 5 | متوسط | no | no | YES | no | D-33 · D-34 · C-3 | — |
| [F-41](#f-41) | An order keeps the campaign that brought it | 1 | متوسط | no | no | no | no | — | — |
| [F-42](#f-42) | The cart names the line that is gone, and the shelf shows the door's price | 2 | متوسط | shown figure | no | no | no | D-35 | — |
| [F-43](#f-43) | Staff screens of the store: a question before a stop, and nothing typed is lost | 5 | متوسط | no | no | no | no | D-36 · D-37 | — |
| [F-44](#f-44) | Public images and the cached landing page | 2 | متوسط | no | no | no | no | — | — |
| [F-45](#f-45) | Jobs: «ran today» means «succeeded today» | 2 | متوسط | indirectly | no | no | no | D-38 | — |
| [F-46](#f-46) | Settings carry a version | 2 | متوسط | no | no | no | no | D-39 | F-09 |
| [F-47](#f-47) | The audit trail, the permission screens and the apps' addresses | 5 | متوسط | no | no | no | no | D-40 · D-41 · D-42 · D-43 | — |
| [F-48](#f-48) | Performance: read what the screen shows | 6 | متوسط | no | no | no | no | — | F-13, F-01 |
| [F-49](#f-49) | Small ends of the screens | 15 | متوسط | no | YES | no | no | D-44 · D-45 · D-46 | — |
| [F-50](#f-50) | Two small finance ends | 2 | منخفض | YES | no | no | no | — | — |

3 steps close a critical finding, 30 close a high one at worst, 16 a medium one, 1 a low one. The numbers follow that order — **F-01 … F-03 critical, F-04 … F-34 high, F-35 … F-49 medium, F-50 low** — with one exception that is written on the step: F-33 («One store-day everywhere») is medium by itself and stands before F-34 because F-34 builds on it.

## The order, in words

1. **First, the three critical steps — F-01, F-02, F-03.** F-01 is the hole of order SY1-2026-2283 (A-001) with the two holes of the same shape beside it (A-003, A-004); F-02 is its twin on the arrows (A-002); F-03 is the nightly backup that does not reach the database (A-109). F-03 touches nothing the other two touch and can be done the same day by another agent.
2. **Then the high steps, F-04 … F-34**, in this order: what loses an order, money or a typed form in daily work (F-04 the double order of «طلب سريع», F-05 the refusal that looks like a success, F-06 the pieces card, F-07 the commission that stopped accruing, F-08 the store cookie shared by two tabs, F-09 the refresh that wipes typing, F-10 the offer after an edit, F-11 the staff order door, F-12 the doors that take an id from another store); then area by area — the desk and postponed orders (F-13, F-14), the rules editor (F-15), shipping (F-16 … F-20), stock and offers (F-21 … F-23), finance (F-24 … F-27), the intake doors (F-28 … F-31), the public doors (F-32) and the reports (F-33, F-34).
3. **Then the medium steps, F-35 … F-49**, ending with the two batches — F-48 (performance) and F-49 (small ends of the screens) — each of which can be split further, one finding per PR, without harm. **F-50** closes the two low finance ends.

Steps that share no file can run in parallel, one agent per branch (AGENTS.md). The chains that must run in order, because they change the same files: F-01 → F-02 → F-05 (the order window) · F-01 → F-10 (the lines form) · F-13 → F-48 (the desk screen) · F-09 → F-46 (the settings screens) · F-33 → F-34 and F-33 → F-37 (the store-day helper) · F-07 → F-26 (the commission accrual).

**Paths of the storefront overhaul.** 7 steps touch them: F-09 · F-32 · F-41 · F-42 · F-43 · F-44 · F-46. Each of those steps says, in its table («Whose paths»), which part is done on the storefront branch or with its owner's agreement and which part is not.

## Steps that wait for the owner

30 of the 50 steps have a question in [03-decisions-for-ahmad.md](03-decisions-for-ahmad.md). For most of them only ONE finding of the step waits; the rest of the step can be merged first — the step's own text says which part.

| Step | Waits for | Why |
|---|---|---|
| F-04 | D-01 | creating an order from the staff screens: one key per typed order (order-creation path) |
| F-07 | D-02 · C-2 | commission that was never accrued: write the missing entries, from which date · how many delivered orders have no commission entry (A-068) |
| F-10 | D-03 | after an edit of the lines: re-bind the offer and its delivery promise, or keep the first promise |
| F-11 | D-04 · D-05 | who may set a price when an order is created by hand · an order worth nothing at the systems door: refuse or accept |
| F-12 | D-06 · D-07 · D-08 | the landing-chats inbox: by store, by country, or company-wide · wallets across stores: who may edit, stop, delete and count · the manufacturing screen and the cost key |
| F-14 | D-09 · D-10 | a postponed order given back before its date · the hour of a postponement |
| F-15 | D-11 | two people saving the rules: last save wins, or a refused stale save — only for the stale-save refusal; the rest needs no ruling |
| F-17 | D-12 | a courier change with a different fee (before handover, from an agent) — for A-047 only |
| F-18 | D-13 | the replacement of a transfer after handover: off the trolley or a full joiner |
| F-19 | D-14 · D-15 | a parcel «تم التسليم» not yet settled at the returns desk — A-050 · «استلام الكل»: the count she attested or the set at the press — A-051 |
| F-20 | D-16 | a delivery or return recorded at the desks: tell the apps and the ad platform — the backlog holds this as RV1738 «needs owner» |
| F-22 | D-17 | when a product may be deleted |
| F-25 | D-18 | the commission table: the store's or the company's — A-072 |
| F-26 | D-19 | a tier commission: when is it owed |
| F-27 | D-20 | «قيد عكسي» on money that has its own owner |
| F-28 | D-21 | the open WhatsApp thread: fresher at the cost of more reads — A-089 only: the backlog holds it as RV368 «حمل مقابل تحديث» |
| F-29 | D-22 | the Zaki Pages cart order: stand it down before or after the customer's own order |
| F-30 | D-23 | the bot's yes: a short list of agreement words, or a longer list of refusals |
| F-32 | D-24 · D-25 · D-26 | which product statuses stop the sale at the public doors — A-097 · a price that changed between opening the page and pressing the button — A-099 · one order per press at the public doors (stored key) — A-104 |
| F-33 | D-27 | the day of the reports: every figure moves by the 00:00-03:00 slice once |
| F-34 | D-28 · D-29 · D-30 | typed campaign spend over a short period — A-110 · an ad account whose currency is not the store's — A-111 · the company summary and its currencies — A-113 |
| F-38 | D-31 | an expense paid from a wallet of another currency |
| F-39 | D-32 | revenue of a partial delivery before the courier statement |
| F-40 | D-33 · D-34 · C-3 | an API claim that never finished: after how long is it abandoned — A-091 · the order-number retry at four doors (order-creation path) — A-095 · the value of TRUST_PROXY on the server (A-093) |
| F-42 | D-35 | a dead line in the cart: dropped by itself or named |
| F-43 | D-36 · D-37 | a changed address of a published page: redirect by itself or a suggestion — A-103 · which one-press actions must ask first — A-121 |
| F-45 | D-38 | a daily job that failed: retried the same day, how many times |
| F-46 | D-39 | settings saved by two people: versioned saves |
| F-47 | D-40 · D-41 · D-42 · D-43 | the super admin's rows in the audit log — A-127 · the roles list for whoever creates employees — A-128 · webhook addresses of apps: an allow-list — A-129 · the countries card of an employee who holds «إدارة البلدان» — A-132 |
| F-49 | D-44 · D-45 · D-46 | an override that takes an order off «مؤكَّد»: release its stock — A-018 · the scope of a product code (SKU): per store or per company — A-066 · after a forced sign-in: back to where she was — A-134 |

Steps whose purpose touches a fixed blocker of AGENTS.md (the owner's yes before the PR is opened):

- **order creation changed** — F-04 · F-11 · F-29 · F-32 · F-40
- **money arithmetic or a money figure changed** — F-07 · F-10 · F-11 · F-17 · F-18 · F-24 · F-26 · F-27 · F-38 · F-39 · F-50 (a displayed figure only: F-25 · F-33 · F-34 · F-42)
- **a migration** — F-34 · F-38 (additive, with rollback); F-32 only if its stored key is chosen
- **stock written differently** — F-10 · F-11 · F-21 · F-49

---

## The steps

<!-- ci-addendum:begin -->
<a id="f-00"></a>
### F-00 — A test waits for what an effect does (before F-01; outside the 50)

| | |
|---|---|
| Closes | [Appendix C of 01-findings.md](01-findings.md#appendix-c) — two existing tests that fail by timing. None of the 136 |
| Risk | low — two test files; no application code, no door, no arithmetic, no schema |
| Migration | no |
| Money | no |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | nothing — it can start now |
| After | no earlier step. Best merged before F-01, so that a red `check` on any later step can be believed |

**What it closes**

- `src/components/confirmation/rules-editor/simple/versions/the-save-bar-and-versions.test.tsx:218` — the toast «انلغى التعديل المعلّق» is asserted on the line after the wait for the banner to leave, with no wait of its own.
- `src/components/screens/a-copy-button-sits-beside-every-order-number.test.tsx:161` — the count of server calls is taken while the screen's own second read may not have started.

**The rule the system must follow**

A test asserts what a passive effect does only inside a wait. `waitFor` and `findBy…` return once the page changed; what a `useEffect` of that same commit does — a toast, a child's first read — can come a task later. And a test that counts calls counts them only when the screen has finished asking by itself.

**Code change** (two test files; nothing else)

- `the-save-bar-and-versions.test.tsx:218` becomes

  ```ts
  await waitFor(() => expect(toasts.map((t) => t.text)).toEqual(['انلغى التعديل المعلّق']));
  ```

  — the form lines 140, 168 and 234 of the same file already use.
- `a-copy-button-sits-beside-every-order-number.test.tsx`, before line 161:

  ```ts
  // the screen's own reads are over before anything is counted
  await waitFor(() => expect(apiJson.mock.calls.map((c) => String(c[0]).split('?')[0])).toContain('/api/settings/confirmation-center'), WAIT);
  ```

  (`waitFor` joins the file's import from `@testing-library/react`.) The alternative with the same result is to mock `WinbackSettingsCard` away in this file — the case is about the copy button. The lead's ruling is the wait: it keeps the real screen.
- No change to `EngineEditorMount.tsx`, `useEngineEditor.ts`, `WinbackScreen.tsx` or `WinbackSettingsCard.tsx`: the product is right in both cases.

**Tests that must fail before and pass after**

Both fail by timing, so «fails before» is a rate and not a certainty: one green run proves nothing. The step is proved by repeating the two real cases — give the case the option `{ repeats: 199 }` (vitest then runs it 200 times in one go, hooks included, and lists every round that failed; a local edit, never committed) and run its file with `-t '<the name of the case>'`. The audit did exactly this on copies of the two files, six runs of each — [proofs/ci/the-two-real-cases-200-times-in-a-row.md](proofs/ci/the-two-real-cases-200-times-in-a-row.md):

- **Before the change** — `the-save-bar-and-versions.test.tsx`, the case «a waiting change draws the banner and the pending row; «إلغاء» cancels it through the door»: red in 5 of 6 runs (16 failing rounds of 1,200), each «expected [] to deeply equal [ 'انلغى التعديل المعلّق' ]» at line 218. `a-copy-button-sits-beside-every-order-number.test.tsx`, the case «the button sits beside the link, copies the number, and nothing is sent»: red in 6 of 6 runs (16 of 1,200), each «expected 2 to be 1» at line 164. One of the 12 runs passed all 200 rounds: a green run before the change is run again, not believed.
- **After the change** — the same 200 rounds: 0 failing rounds of 1,200 for the first and 0 of 1,200 for the second.

Why they fail is counted by the audit's two measurements (kept as text; run them from a scratch folder as [proofs/README.md](proofs/README.md) says):

- [`ci/the-toast-of-a-cancelled-change-is-said-a-task-after-the-banner-leaves.test.tsx`](proofs/ci/the-toast-of-a-cancelled-change-is-said-a-task-after-the-banner-leaves.test.tsx.md) — the toast list is still empty at line 218 in 4 of 200 rounds idle and 2 of 200 loaded; waited for, the toast is said in 200 of 200 and 200 of 200.
- [`ci/the-winback-screen-starts-a-second-read-after-its-rows-are-drawn.test.tsx`](proofs/ci/the-winback-screen-starts-a-second-read-after-its-rows-are-drawn.test.tsx.md) — only one of the screen's two reads has started at line 161 in 4 of 200 rounds idle and 2 of 200 loaded; counted after the screen's reads, the count holds in 200 of 200 and 200 of 200.

**What could break**

- Nothing in the product: no file outside the two tests changes.
- A wait hides a slow regression only up to its timeout (`waitFor`: 1 second by default; `WAIT` in the second file: 8 seconds). A toast that is never said, or a press that does ask the server, still fails the test.
- The second test now names the settings card's door. If the card stops reading when it mounts, the wait times out and the test says so. That is the price of counting calls on a screen that asks by itself; mocking the card away has no such tie.

**Existing tests that protect it**

- the other cases of the two files, unchanged — among them the three toast assertions that already wait (lines 140, 168, 234) and the two other screens of the copy-button file
- `src/components/confirmation/rules-editor/simple/state/useEngineEditor.test.tsx` — the editor's own state («cancelPending removes the waiting change»)
- `src/components/orders/OrderRef.test.tsx` and `src/components/orders/an-order-number-is-drawn-by-one-component.test.ts` — the copy button itself

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-00: A test waits for what an effect does

Closes Appendix C of docs/audit/2026-12-oms-audit/01-findings.md (step F-00 of 02-fix-plan.md). Tests only.

**What must work**
- `the-save-bar-and-versions.test.tsx`: the toast «انلغى التعديل المعلّق» is asserted inside `waitFor`, like the three other toast assertions of the file.
- `a-copy-button-sits-beside-every-order-number.test.tsx`: the count of server calls is taken only after the screen's own reads are over (the settings card's read has started); the press still copies «ORD-W1» and the count still does not move.
- No file outside these two tests changes.

**Tests**
- the «before» is on record: the audit's runs of the two cases as they are — red in 5 and 6 runs of 6, «expected [] to deeply equal [ 'انلغى التعديل المعلّق' ]» at line 218 and «expected 2 to be 1» at line 164 — are docs/audit/2026-12-oms-audit/proofs/ci/the-two-real-cases-200-times-in-a-row.md. To see it again, put `{ repeats: 199 }` on the case locally (never committed) and run its file with `-t`. It is a rate and it depends on the machine: a green run of 200 is run again, not believed, and a machine on which the race never loses proves nothing either way
- after the change, the same 200 rounds of each case: 0 failing rounds, three runs in a row
- the option is taken off before the commit; no other test is edited and the whole suite stays green

**Edge cases**
- A toast that is never said still fails the first test (the wait times out after 1 second).
- A press that asks the server still fails the second test: the mock throws on any write, and the count is compared after the press.
- A test that names a calendar day pins the clock in the same file (`vi.useFakeTimers({ toFake: ['Date'] })`), as `5c2dea5` and `062cca0` did for the two tests that failed at midnight UTC.
- No test is skipped, retried or given a longer timeout to get green.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````
<!-- ci-addendum:end -->

<a id="f-01"></a>
### F-01 — The order window never decides over an open draft

| | |
|---|---|
| Closes | [A-001](findings/orders.md#a-001) (حرج) · [A-003](findings/orders.md#a-003) (حرج) · [A-004](findings/orders.md#a-004) (عالي) |
| Risk | medium — a guard on the busiest window of the system; no door, no arithmetic and no schema changes |
| Migration | no |
| Money | no (it protects the amount; nothing is computed differently) |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | nothing — it can start now |
| After | no earlier step |

**Findings closed**

- [A-001](findings/orders.md#a-001) — حرج — The order window decides on the SAVED order while an unsaved edit of «بيانات الطلب» is open: the 3-piece / 50 draft is dropped and the order is confirmed at 1 piece / 25 (order SY1-2026-2283)
- [A-003](findings/orders.md#a-003) — حرج — An unsaved change of the address or the governorate in «معلومات العميل» is dropped by «تأكيد الطلب»: the order is confirmed to the old address
- [A-004](findings/orders.md#a-004) — عالي — A colour changed in «المقاس واللون لكل قطعة» but not saved is dropped by «تأكيد الطلب», and the box silently flips back

**The rule the system must follow**

A window never decides over an open edit, and a decision says what it decides. While any card of the order window holds input that differs from the saved order, every button that writes a decision is shut and a sentence names the card; the confirm dialog restates the saved order it is about to confirm.

**Code change**

- New `src/components/orders/order-drafts.tsx`: a context (`OrderDraftsProvider`, `useOrderDraft(key, { dirty, label })`, `useOpenDrafts()`) mounted by `OrderDetailModal` around its cards. A card registers while it holds input that differs from the saved order, and unregisters on save, cancel and unmount.
- The cards register with their Arabic title: `OrderLinesCard.tsx`, `CustomerCard.tsx`, `OrderPieces.tsx` (a box differs from the saved unit), `ShippingSection.tsx` (an open sub-form with typed input), `OrderNotes.tsx` (a non-empty box), `OrderPieceCorrection.tsx`, the «جهة الطلب» edit.
- `ConfirmationActions.tsx`: every button that writes (confirm, reject, postpone, follow-up, no-answer, wrong number, the duplicate verdicts, «العميل أجاب») reads `useOpenDrafts()`; it is shut and the sentence is drawn above the buttons (a phone has no tooltip — drawn like `proofReason`, `ConfirmationActions.tsx:519-523`); `submitAction` checks again before its first request.
- `OrderPieces.tsx`: while the lines form is open and its count differs from the saved one, the card is replaced by «احفظ بيانات الطلب أولاً — عدد القطع تغيّر» and «حفظ القطع» is shut.
- `OrderDetailModal.tsx`: `navigateToOrder` and `onClose` (X, Escape, backdrop) ask «عندك تعديل غير محفوظ — تجاهله؟» when a draft is registered; a `beforeunload` listener while one is.
- The confirm dialog (`ConfirmationActions.tsx:542-560`) restates the saved order — lines (name × count), offer, goods total, governorate, pieces — read from `order`, the same object whose `version` is sent.
- After a successful decision the window re-reads the order and closes every form (today the form survives the confirmation).

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`orders/a-yes-is-not-recorded-over-an-unsaved-lines-draft.test.tsx`](proofs/orders/a-yes-is-not-recorded-over-an-unsaved-lines-draft.test.tsx.md) — A-001

Scripts and outputs of the audit to run again on the branch (local copy only):

- [`runtime/a001.mjs`](proofs/runtime/a001.mjs.md) — A-001
- [`runtime/s4-customer-draft.mjs`](proofs/runtime/s4-customer-draft.mjs.md) — A-003
- [`runtime/s-multi.mjs`](proofs/runtime/s-multi.mjs.md) — A-004

To write with the fix:

- `src/components/orders/the-window-never-decides-over-an-open-edit.test.tsx` — render the window, open the lines form, change the count: «تأكيد الطلب», «العميل رفض» and «حفظ القطع» are disabled and the sentence names «بيانات الطلب»; «إلغاء» of the form re-opens them. The same file with the customer card (A-003) and the pieces card (A-004).
- `src/components/orders/the-confirm-dialog-says-what-is-confirmed.test.tsx` — the dialog prints the saved lines, offer, total, governorate and pieces.
- «closing over a draft asks» and the control «a save in the customer card leaves the lines draft open» (must stay green).
- The Playwright scripts `proofs/runtime/a001.mjs.md` (both widths), `proofs/runtime/s4-customer-draft.mjs.md` and `proofs/runtime/s-multi.mjs.md` (s7) re-run on the branch and end «not reproduced».

**What could break**

- A card that registers «dirty» wrongly would shut the decisions for no reason — every registration needs its own test of the clean case.
- The confirm path gains a client-side refusal; the doors do not change, so a client that does not register (the desk's inline buttons, the API) behaves as today.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/app/api/orders/[id]/a-confirmed-order-cannot-lose-a-colour.test.ts`
- `src/components/orders/a-refused-call-or-lock-is-said.test.tsx`
- `src/components/orders/the-order-window-asks-about-a-confirmed-twin.test.tsx`
- `src/components/orders/the-two-confirmation-cards-speak-alike.test.tsx`
- `src/components/orders/a-changed-count-on-a-confirmed-order-asks-for-the-price.test.tsx`
- `src/components/orders/order-discount-live.test.tsx`

139 existing test files import or read the 7 source files this step names; the closest:

- `src/components/orders/the-arrows-are-not-drawn-greyed.test.tsx`
- `src/components/orders/the-cost-panel-follows-the-finance-key.test.tsx`
- `src/components/orders/the-order-sheet-reads-in-phone-order.test.tsx`
- `src/components/orders/the-sheet-asks-nothing-on-an-open-trolley.test.tsx`
- `src/components/orders/the-sheet-offers-the-delivery-box-while-the-parcel-is-here.test.tsx`
- `src/components/orders/the-sheet-says-who-holds-the-order.test.tsx`
- `src/components/orders/the-order-cards-fit-a-phone.test.tsx`
- `src/components/orders/the-holders-own-window-says-it-applies-at-once.test.tsx`
- `src/components/orders/the-order-window-stands-on-the-kit.test.tsx`
- `src/components/ui/Sheet.test.tsx`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-001](findings/orders.md#a-001) · [A-003](findings/orders.md#a-003) · [A-004](findings/orders.md#a-004). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-01: The order window never decides over an open draft

Closes A-001, A-003, A-004 of docs/audit/2026-12-oms-audit/01-findings.md (step F-01 of 02-fix-plan.md).

**What must work**
- With «بيانات الطلب» open and changed (count, price or offer), «تأكيد الطلب», «العميل رفض», «تأجيل», «متابعة», «لا يرد», «رقم خاطئ», the duplicate verdicts, «العميل أجاب» and «حفظ القطع» are shut, and a sentence above them names the card that holds the draft.
- The same for an unsaved address or governorate in «معلومات العميل» and for an unsaved colour in «المقاس واللون لكل قطعة».
- While the lines form's count differs from the saved one, the pieces card shows «احفظ بيانات الطلب أولاً — عدد القطع تغيّر» instead of the saved pieces.
- The confirm dialog lists what is being confirmed (lines × count, offer, goods total, governorate, pieces) from the saved order.
- After a decision the window re-reads the order and no form stays open.
- Closing the window (X, Escape, backdrop), the arrows and leaving the page ask when a draft is open.

**Tests** (each fails before the change and passes after it)
- the audit's proof `orders/a-yes-is-not-recorded-over-an-unsaved-lines-draft.test.tsx`, copied into src/ beside the code it tests
- `src/components/orders/the-window-never-decides-over-an-open-edit.test.tsx` — render the window, open the lines form, change the count: «تأكيد الطلب», «العميل رفض» and «حفظ القطع» are disabled and the sentence names «بيانات الطلب»; «إلغاء» of the form re-opens them. The same file with the customer card (A-003) and the pieces card (A-004).
- `src/components/orders/the-confirm-dialog-says-what-is-confirmed.test.tsx` — the dialog prints the saved lines, offer, total, governorate and pieces.
- «closing over a draft asks» and the control «a save in the customer card leaves the lines draft open» (must stay green).
- The Playwright scripts `proofs/runtime/a001.mjs.md` (both widths), `proofs/runtime/s4-customer-draft.mjs.md` and `proofs/runtime/s-multi.mjs.md` (s7) re-run on the branch and end «not reproduced».
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- A form that is open and unchanged shuts nothing (the registration compares with the saved order, not «the form is open»).
- «إلغاء» of the form re-opens the buttons at once.
- A save in one card leaves another card's draft open and still registered.
- The desk («شغلي») opens this same window through «افتح وعدّل» (`shughli/CardDetails.tsx`): same behaviour there; its own inline fields are F-13.
- 390px: the sentence is drawn on the page, not in a tooltip.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-02"></a>
### F-02 — A form belongs to one order

| | |
|---|---|
| Closes | [A-002](findings/orders.md#a-002) (حرج) · [A-011](findings/orders.md#a-011) (متوسط) |
| Risk | low to medium — client only; the door already refuses a stale version |
| Migration | no |
| Money | no |
| Stock | no |
| Customer data | no (the save path of customer data is touched; nothing new leaves) |
| Order creation | no |
| Published contract | no |
| Owner first | nothing — it can start now |
| After | F-01 (the drafts registry asks before the arrows) |

**Findings closed**

- [A-002](findings/orders.md#a-002) — حرج — «الطلب السابق / التالي» with the lines form open: the draft made on order A is saved onto order B
- [A-011](findings/orders.md#a-011) — متوسط — after the arrows the edit lock is released for the wrong order: the order she edited stays locked up to 5 minutes, and the first one stays locked while she walks the list

**The rule the system must follow**

A card's input belongs to one order at one version and dies with it; the lock that is released is the lock that was taken.

**Code change**

- `OrderDetailModal.tsx`: `key={order.id}` on `CustomerCard`, `OrderLinesCard`, `ShippingSection`, `OrderNotes`, `ConfirmationActions` (the id only, so a save that moves the version does not close another card's form; the pieces card is fixed in F-06); reset `channelOpen` / `channelDraft` in `navigateToOrder`; draw the waiting state whenever the order held is not the one asked for (clear `order` on close and when `orderId` changes); `navigateToOrder` asks through the registry of F-01 before it loads; correct the comment at `:255-258`.
- `CustomerCard.tsx` and `OrderLinesCard.tsx`: capture `order.id` and `order.version` in `openForm` and send THAT version (or only the fields she changed, as `src/components/ops/PrepEditSheet.tsx:79-88` already does); on 409 keep the form and say the order changed.
- The edit-lock hook: release `lockedOrderIdRef.current` (the hook knows what it locked) instead of the prop, in both effects, on close / unmount and when the shown order changes; `navigateToOrder` releases before it loads; the cards call a release after save and cancel.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`frontend/a-form-left-open-does-not-ride-the-arrows-onto-the-next-order.test.tsx`](proofs/frontend/a-form-left-open-does-not-ride-the-arrows-onto-the-next-order.test.tsx.md) — A-002 · A-011
- [`frontend/an-open-customer-form-does-not-write-back-what-somebody-else-changed.test.tsx`](proofs/frontend/an-open-customer-form-does-not-write-back-what-somebody-else-changed.test.tsx.md) — A-002
- [`frontend/the-order-window-does-not-show-the-previous-order-while-the-next-one-loads.test.tsx`](proofs/frontend/the-order-window-does-not-show-the-previous-order-while-the-next-one-loads.test.tsx.md) — A-002
- [`orders/the-arrows-do-not-carry-an-open-lines-draft-to-another-order.test.tsx`](proofs/orders/the-arrows-do-not-carry-an-open-lines-draft-to-another-order.test.tsx.md) — A-002
- [`orders/the-window-gives-each-order-its-own-cards.test.tsx`](proofs/orders/the-window-gives-each-order-its-own-cards.test.tsx.md) — A-002

Scripts and outputs of the audit to run again on the branch (local copy only):

- [`runtime/s1-prevnext.mjs`](proofs/runtime/s1-prevnext.mjs.md) — A-002

To write with the fix:

- `src/components/orders/a-draft-does-not-outlive-its-order.test.tsx` — open the form on A, go to B: the form is closed and no `PATCH` carries B's id with A's lines.
- «the arrows ask when a draft is open»; «a 409 keeps what she typed»; a card-level twin for `OrderLinesCard`.
- Hook tests: «arrows, edit, close → DELETE goes to the edited order»; «the heartbeat stops when the loaded order changes»; «the arrow releases the order she leaves».
- `proofs/runtime/s1-prevnext.mjs.md` re-run shows «formOpen: false».

**What could break**

- A keyed card remounts when the order changes: any state meant to survive the arrows is lost (none was found).
- A form that sends the version it opened on is refused more often when two people edit one order — that is the intent; the sentence must say why.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/components/orders/the-order-window-asks-about-a-confirmed-twin.test.tsx`
- `src/components/orders/a-refused-call-or-lock-is-said.test.tsx`
- `src/components/orders/order-lines-stored-total.test.tsx`

204 existing test files import or read the 15 source files this step names; the closest:

- `src/components/orders/the-arrows-are-not-drawn-greyed.test.tsx`
- `src/components/orders/the-cost-panel-follows-the-finance-key.test.tsx`
- `src/components/orders/the-order-sheet-reads-in-phone-order.test.tsx`
- `src/components/orders/the-sheet-asks-nothing-on-an-open-trolley.test.tsx`
- `src/components/orders/the-sheet-offers-the-delivery-box-while-the-parcel-is-here.test.tsx`
- `src/components/orders/the-sheet-says-who-holds-the-order.test.tsx`
- `src/components/orders/the-order-cards-fit-a-phone.test.tsx`
- `src/components/screens/the-orders-list-stands-on-the-kit.test.tsx`
- `src/app/api/orders/each-order-action-asks-its-own-key.test.ts`
- `src/components/orders/the-holders-own-window-says-it-applies-at-once.test.tsx`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-002](findings/orders.md#a-002) · [A-011](findings/orders.md#a-011). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-02: A form belongs to one order

Closes A-002, A-011 of docs/audit/2026-12-oms-audit/01-findings.md (step F-02 of 02-fix-plan.md).

**What must work**
- «الطلب السابق / التالي» with a form open: the form of order A is closed (after the question of F-01) and nothing typed for A can be saved onto B.
- A window re-opened on another order over a slow line shows the waiting state, never the previous order's cards.
- A form sends the version it was opened on; when a colleague saved meanwhile, the save is refused and the form keeps what she typed with a clear sentence.
- The edit lock is released on the order she edited, on close and on every arrow.

**Tests** (each fails before the change and passes after it)
- the audit's proof `frontend/a-form-left-open-does-not-ride-the-arrows-onto-the-next-order.test.tsx`, copied into src/ beside the code it tests
- the audit's proof `frontend/an-open-customer-form-does-not-write-back-what-somebody-else-changed.test.tsx`, copied into src/ beside the code it tests
- the audit's proof `frontend/the-order-window-does-not-show-the-previous-order-while-the-next-one-loads.test.tsx`, copied into src/ beside the code it tests
- the audit's proof `orders/the-arrows-do-not-carry-an-open-lines-draft-to-another-order.test.tsx`, copied into src/ beside the code it tests
- the audit's proof `orders/the-window-gives-each-order-its-own-cards.test.tsx`, copied into src/ beside the code it tests
- `src/components/orders/a-draft-does-not-outlive-its-order.test.tsx` — open the form on A, go to B: the form is closed and no `PATCH` carries B's id with A's lines.
- «the arrows ask when a draft is open»; «a 409 keeps what she typed»; a card-level twin for `OrderLinesCard`.
- Hook tests: «arrows, edit, close → DELETE goes to the edited order»; «the heartbeat stops when the loaded order changes»; «the arrow releases the order she leaves».
- `proofs/runtime/s1-prevnext.mjs.md` re-run shows «formOpen: false».
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- A save that moves the version of the same order does not close another card's open form.
- The same order re-read under an open form (the list's 30-second refresh, a colleague's save).
- The arrows at the first and last order of the list.
- F5 with the lock held: the lock expires by itself (5 minutes) — unchanged.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-03"></a>
### F-03 — The nightly backup reaches the database

| | |
|---|---|
| Closes | [A-109](findings/admin.md#a-109) (حرج) |
| Risk | low — two scripts and a document; nothing of the app's request path |
| Migration | no |
| Money | no |
| Stock | no |
| Customer data | no (it is the copy of all of them) |
| Order creation | no |
| Published contract | no |
| Owner first | nothing — it can start now |
| After | no earlier step |

**Findings closed**

- [A-109](findings/admin.md#a-109) — حرج — The nightly backup never reaches the database: `pg_dump` is given the URL in `PGDATABASE`, which libpq reads as a database NAME

**The rule the system must follow**

The backup dials exactly the database the app dials, and its test is one that connects.

**Code change**

- `src/lib/backup.ts › takeBackup` (`:97`, `env: { PGDATABASE: url }`) and `scripts/restore-drill.ts:40`: parse `DATABASE_URL` with `new URL()` and pass `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` (percent-decoded), `PGDATABASE` (the path without `/`) and `PGSSLMODE` from `sslmode`; drop the Prisma-only query parameters (`schema`, `connection_limit`, `pool_timeout`); when `schema` is not `public` pass `--schema`.
- `DEPLOY.md:59` — the file at the root of the repository (`docs/ops/DEPLOY.md` holds no such command): correct the same command.
- `src/lib/backup.test.ts:145`: replace the source-text pin (`expect(src).toContain('PGDATABASE: url')`) by the behaviour.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`admin/the-nightly-backup-reaches-the-database-its-url-names.test.ts`](proofs/admin/the-nightly-backup-reaches-the-database-its-url-names.test.ts.md) — A-109

To write with the fix:

- The proof file must pass: `pg_dump` is started with a host, a port, a user and a database NAME taken from the URL.
- «a percent-encoded password is decoded»; «`?schema=` is not handed to libpq»; «sslmode travels».
- One manual run on the server by the owner after the deploy («شغّلها الآن» on the backup job, then the file's size) — written in the PR as the last check, not done by the implementer.
- Independently of this step, the owner's check C-1 of 03-decisions-for-ahmad.md (a look at the server's backup folder) tells whether any usable backup exists TODAY; it does not block the fix.

**What could break**

- Only the backup job and the restore drill; `src/lib/backup.test.ts` (prune, health, file name) protects the rest of the module.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/lib/backup.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-109](findings/admin.md#a-109). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-03: The nightly backup reaches the database

Closes A-109 of docs/audit/2026-12-oms-audit/01-findings.md (step F-03 of 02-fix-plan.md).

**What must work**
- The nightly job «daily-backup» writes a dump of the database named by `DATABASE_URL`, and the health line of the job says so.
- `scripts/restore-drill.ts` restores that dump.
- The deploy document shows the working command.

**Tests** (each fails before the change and passes after it)
- the audit's proof `admin/the-nightly-backup-reaches-the-database-its-url-names.test.ts`, copied into src/ beside the code it tests
- The proof file must pass: `pg_dump` is started with a host, a port, a user and a database NAME taken from the URL.
- «a percent-encoded password is decoded»; «`?schema=` is not handed to libpq»; «sslmode travels».
- One manual run on the server by the owner after the deploy («شغّلها الآن» on the backup job, then the file's size) — written in the PR as the last check, not done by the implementer.
- Independently of this step, the owner's check C-1 of 03-decisions-for-ahmad.md (a look at the server's backup folder) tells whether any usable backup exists TODAY; it does not block the fix.
- every existing test stays green without being edited, except `src/lib/backup.test.ts:145` — it pins the old source text (`expect(src).toContain('PGDATABASE: url')`) and is rewritten to pin the behaviour

**Edge cases**
- A password with `@`, `:` or `%` in it.
- A URL with `?schema=public&connection_limit=5`.
- A URL with no port.
- `sslmode=require`.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-04"></a>
### F-04 — «طلب سريع جديد»: one press is one order

| | |
|---|---|
| Closes | [A-010](findings/orders.md#a-010) (عالي) |
| Risk | low — the ledger exists and the staff door already honours the key; the AI-intake door learns it |
| Migration | no |
| Money | no |
| Stock | no |
| Customer data | no |
| Order creation | YES (the path that creates an order: fixed blocker — the owner's yes first) |
| Published contract | no |
| Owner first | [D-01](03-decisions-for-ahmad.md#d-01) |
| After | no earlier step |

**Findings closed**

- [A-010](findings/orders.md#a-010) — عالي — «انتهت مهلة الطلب … وحاول مجدداً» on «طلب سريع جديد»: the second press is a second order (the browser form sends no Idempotency-Key)

**The rule the system must follow**

A typed order travels under one key until the form is reset: a retry after a lost or slow answer is the same order, never a second one.

**Code change**

- `src/components/orders/CreateOrderModal.tsx`: make a key when the form opens or resets (`crypto.randomUUID()`), send it as `Idempotency-Key` on every submit of that draft, and take a new one when the body changes (the door refuses a different body under an old key). `POST /api/orders` already honours the header (`src/app/api/orders/route.ts:187-192`, `withAppIdempotency`).
- `src/components/orders/AiOrderModal.tsx`: the same; its door (`/api/orders/ai-intake`) must learn the header through the same `withAppIdempotency`.
- `src/components/orders/ImportOrdersDialog.tsx`: one key per row.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`frontend/a-timed-out-order-is-sent-again-as-the-same-order.test.tsx`](proofs/frontend/a-timed-out-order-is-sent-again-as-the-same-order.test.tsx.md) — A-010

Scripts and outputs of the audit to run again on the branch (local copy only):

- [`runtime/quick-order-slow.mjs`](proofs/runtime/quick-order-slow.mjs.md) — A-010

To write with the fix:

- The proof file must pass: a timed-out order sent again is the same order.
- «a changed body gets a new key»; a route test that a repeated key at the AI-intake door returns the first order.
- `proofs/runtime/quick-order-slow.mjs.md` re-run: one order for the one phone.

**What could break**

- A changed body under an old key is refused by the door: the client must renew the key whenever the form changes.
- The AI-intake door stays local-only for the model (`aiChat({ localOnly: true })`); the key is read before any model call and stores no customer text of its own beyond what the ledger already stores for the app door.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/app/api/orders/multi-line.test.ts`
- `src/components/orders/confirm-now-in-the-new-order-form.test.tsx`

470 existing test files import or read the 6 source files this step names; the closest:

- `src/components/orders/the-price-boxes-and-their-doors-agree.test.tsx`
- `src/components/screens/a-held-order-shows-whose-it-is.test.tsx`
- `src/components/screens/a-printed-batch-gets-its-moment.test.tsx`
- `src/components/screens/an-order-link-opens-the-order-it-names.test.tsx`
- `src/components/screens/orders-buttons-follow-their-doors.test.tsx`
- `src/components/screens/the-bar-sits-where-the-thumb-is.test.tsx`
- `src/components/screens/the-busiest-screens-keep-the-main-action-and-fold-the-rest.test.tsx`
- `src/components/screens/the-orders-list-counts-and-late-days.test.tsx`
- `src/components/screens/the-orders-list-does-not-overlap.test.tsx`
- `src/components/screens/the-orders-list-filters-by-who-holds-it.test.tsx`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-010](findings/orders.md#a-010). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-04: «طلب سريع جديد»: one press is one order

Closes A-010 of docs/audit/2026-12-oms-audit/01-findings.md (step F-04 of 02-fix-plan.md).

**What must work**
- «انتهت مهلة الطلب … وحاول مجدداً» followed by a second press creates no second order: the answer is the first order's.
- The same for «إدخال طلب بالذكاء الاصطناعي» and for each row of «استيراد طلبات من ملف».

**Tests** (each fails before the change and passes after it)
- the audit's proof `frontend/a-timed-out-order-is-sent-again-as-the-same-order.test.tsx`, copied into src/ beside the code it tests
- The proof file must pass: a timed-out order sent again is the same order.
- «a changed body gets a new key»; a route test that a repeated key at the AI-intake door returns the first order.
- `proofs/runtime/quick-order-slow.mjs.md` re-run: one order for the one phone.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- She changes a field after the timeout and presses again: a new key, a new order — by intent.
- Two different people typing the same order: not this step (the duplicates rules decide).
- The key is taken anew when the dialog is reopened after a success.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- order creation is on this step's path: the owner's written yes is quoted in the PR before review
- open questions of 03-decisions-for-ahmad.md answered first: D-01
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-05"></a>
### F-05 — A refused decision looks refused

| | |
|---|---|
| Closes | [A-006](findings/orders.md#a-006) (عالي) |
| Risk | medium — the call-proof doors rely on the order of the two requests; the shared `Button` is touched only through its callers |
| Migration | no |
| Money | no |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | nothing — it can start now |
| After | F-01 (the window's re-read after a decision) |

**Findings closed**

- [A-006](findings/orders.md#a-006) — عالي — A refused «تأكيد» shows a green tick and writes the reason behind the dialog; the window never re-reads after the refusal, and every retry writes one more call line «CONFIRMED» on an order that is not

**The rule the system must follow**

A button says what the door said: a refusal never shows a tick, its reason is drawn where she is looking, the window re-reads the order, and one press writes one call line.

**Code change**

- `ConfirmationActions.tsx › handleQuickSubmit`: throw (or return a rejected promise) when `submitAction` returned `false`, so the kit `Button` shows its failure state; draw the feedback sentence inside the `<Modal>` and scroll to it; `submitAction` gets a `catch` that says «انقطع الاتصال — لم يُحفظ القرار».
- On `code === 'VERSION_CONFLICT'` call `onRefreshOrder()` and keep the form open with the note, so the next press carries the new version.
- The contact line of step 1 is written with the neutral result (`ANSWERED`) and the outcome is added by the confirmation door in its own transaction — or the two requests become one door.
- Sweep the other callers of `Button` whose handlers swallow a failure and resolve (`grep -n "onClick={async" src/components` → handlers that `return false` / `setError` without throwing).

**Tests that must fail before and pass after**

Scripts and outputs of the audit to run again on the branch (local copy only):

- [`runtime/lock-expiry.mjs`](proofs/runtime/lock-expiry.mjs.md) — A-006
- [`runtime/s-multi.mjs`](proofs/runtime/s-multi.mjs.md) — A-006

To write with the fix:

- `ConfirmationActions`: a 409 from the confirmation door leaves no tick and shows the sentence inside the dialog.
- «a 409 reloads the order and the next press carries the new version»; «one press writes one attempt».
- The existing pin `src/components/orders/the-order-window-asks-about-a-confirmed-twin.test.tsx:148-159` (it expects NO reload after a refusal) is rewritten with the fix, in the same PR, and the PR says so.

**What could break**

- Any caller that relied on «resolve = success» while showing its own error gets a red flash as well — that is the intent, but each swept caller needs a look.
- The stores that use call proof: the proof must still find the attempt of this decision.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/components/ui/Button.test.tsx`
- `src/components/orders/a-refused-call-or-lock-is-said.test.tsx`
- `src/components/orders/the-two-confirmation-cards-speak-alike.test.tsx`
- `src/components/orders/a-press-leaves-a-line.test.tsx`

90 existing test files import or read the 4 source files this step names; the closest:

- `src/app/api/orders/[id]/confirmation/a-confirmed-twin-stops-the-second-yes.test.ts`
- `src/app/api/orders/[id]/confirmation/a-date-on-a-result-is-a-postponement.test.ts`
- `src/app/api/orders/her-order-opens-and-a-colleagues-does-not.test.ts`
- `src/components/orders/the-order-window-asks-about-a-confirmed-twin.test.tsx`
- `src/lib/twin-refusal.test.ts`
- `src/app/api/confirmation/desks/no-write-door-acts-as-the-agent.test.ts`
- `src/app/api/orders/[id]/confirmation/a-cancel-on-an-open-trolley-is-refused.test.ts`
- `src/app/api/orders/[id]/confirmation/a-closing-that-needs-no-call.test.ts`
- `src/app/api/orders/[id]/confirmation/a-date-takes-the-order-out-of-her-hand.test.ts`
- `src/app/api/orders/[id]/confirmation/a-hand-cannot-write-the-systems-reason.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-006](findings/orders.md#a-006). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-05: A refused decision looks refused

Closes A-006 of docs/audit/2026-12-oms-audit/01-findings.md (step F-05 of 02-fix-plan.md).

**What must work**
- A refused «تأكيد» shows the failure state of the button and the reason inside the dialog, not behind it.
- After a `VERSION_CONFLICT` the window shows the order as it now is (lines, pieces, status) without a manual reload.
- A retry does not add a second call line «CONFIRMED» to an order that is not confirmed.
- A lost connection says «انقطع الاتصال — لم يُحفظ القرار».

**Tests** (each fails before the change and passes after it)
- `ConfirmationActions`: a 409 from the confirmation door leaves no tick and shows the sentence inside the dialog.
- «a 409 reloads the order and the next press carries the new version»; «one press writes one attempt».
- The existing pin `src/components/orders/the-order-window-asks-about-a-confirmed-twin.test.tsx:148-159` (it expects NO reload after a refusal) is rewritten with the fix, in the same PR, and the PR says so.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- The call-proof, plan and rounds settings on: the attempt line is required before the outcome — the order of the two writes must still satisfy the proof.
- Two people confirm the same order: the second sees the first's result.
- The lock-expiry case (`proofs/runtime/lock-expiry.mjs.md`): after a colleague's save the stale window re-reads.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-06"></a>
### F-06 — «حفظ القطع» touches the line it saved

| | |
|---|---|
| Closes | [A-005](findings/orders.md#a-005) (عالي) |
| Risk | low — one card |
| Migration | no |
| Money | no |
| Stock | protects (the size and colour reserved are the ones she picked) |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | nothing — it can start now |
| After | no earlier step |

**Findings closed**

- [A-005](findings/orders.md#a-005) — عالي — «حفظ القطع» on one line throws away the unsaved size/colour picks of the other lines, and says «تم الحفظ»

**The rule the system must follow**

A save touches the line it saved: the unsaved picks of the other lines stay on the screen, still unsaved and still marked.

**Code change**

- `src/components/orders/OrderPieces.tsx › save`: replace `await load()` by a merge — re-read, and keep `draft[id]` for every line whose draft differs from its stored units.
- Key the card by `order.id` alone and re-read with the same merge when the version moves.
- A `busy` flag per line.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`orders/saving-one-lines-pieces-keeps-the-other-lines-picks.test.tsx`](proofs/orders/saving-one-lines-pieces-keeps-the-other-lines-picks.test.tsx.md) — A-005

To write with the fix:

- The proof file must pass.
- «a save in another card keeps the picks».

**What could break**

- The merge must not keep a draft for a line that no longer exists after a lines edit.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/app/api/orders/[id]/a-confirmed-order-cannot-lose-a-colour.test.ts`

68 existing test files import or read the 2 source files this step names; the closest:

- `src/components/orders/the-order-window-stands-on-the-kit.test.tsx`
- `src/components/orders/a-refused-call-or-lock-is-said.test.tsx`
- `src/components/orders/the-arrows-are-not-drawn-greyed.test.tsx`
- `src/components/orders/the-cost-panel-follows-the-finance-key.test.tsx`
- `src/components/orders/the-order-sheet-reads-in-phone-order.test.tsx`
- `src/components/orders/the-pieces-picker-says-how-many-are-free.test.tsx`
- `src/components/orders/the-sheet-asks-nothing-on-an-open-trolley.test.tsx`
- `src/components/orders/the-sheet-offers-the-delivery-box-while-the-parcel-is-here.test.tsx`
- `src/components/orders/the-sheet-says-who-holds-the-order.test.tsx`
- `src/lib/change-request-intent.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-005](findings/orders.md#a-005). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-06: «حفظ القطع» touches the line it saved

Closes A-005 of docs/audit/2026-12-oms-audit/01-findings.md (step F-06 of 02-fix-plan.md).

**What must work**
- With two lines whose pieces were changed, «حفظ القطع» on the first leaves the second's picks as she set them.
- «تم الحفظ» is said for the line that was saved only.

**Tests** (each fails before the change and passes after it)
- the audit's proof `orders/saving-one-lines-pieces-keeps-the-other-lines-picks.test.tsx`, copied into src/ beside the code it tests
- The proof file must pass.
- «a save in another card keeps the picks».
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- The other line's stored units changed meanwhile (a colleague): the stored value wins for boxes she did not touch.
- A failed save keeps every draft.
- A save in «بيانات الطلب» (the version moves) keeps the picks.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-07"></a>
### F-07 — The commission accrual reaches every delivered order

| | |
|---|---|
| Closes | [A-068](findings/finance.md#a-068) (عالي) |
| Risk | medium — the first run writes the entries that were missing, and every night's run now reads the store's whole unpaid set (its ceiling is under «Code change»); the arithmetic of a commission does not change |
| Migration | no (paging needs none) |
| Money | YES (it writes the entries that were missing — the owner reviews the count before the first run) |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | [D-02](03-decisions-for-ahmad.md#d-02) · [C-2](03-decisions-for-ahmad.md#c-2) |
| After | no earlier step |

**Findings closed**

- [A-068](findings/finance.md#a-068) — عالي — The nightly commission accrual re-reads the same 500 delivered orders for ever; once a store holds 500 delivered orders that no rule pays, no new order earns commission

**The rule the system must follow**

A delivered order that a rule pays gets its entry at the next nightly run, however many delivered orders earn nothing; a page of orders that earn nothing never hides the orders behind it.

**Code change**

- `src/lib/jobs/definitions/accrue-commission.ts`: page through the candidates on `id` alone (`orderBy: { id: 'asc' }` and `id: { gt: <the last id of the page before> }`; `deliveredAt` is nullable — `prisma/schema.prisma:1173` — and is no key to page on) and loop until the page is empty: a run always reaches the store's last candidate. In this step no time budget ends a store's sweep early and no cursor is kept between runs: a sweep cut short with nothing remembered would leave the same tail unread every night, which is A-068 again at a higher number.
- Bound the set below by the earliest live rule's `effectiveFrom` for the store (or the date the owner gives in D-02), and keep inside it the delivered orders whose `deliveredAt` is NULL — `accrueForOrder` judges those as of the moment it runs (`src/lib/commission.ts:193`): a bare `gte` drops them without a word. Read them as a sweep of their own (`deliveredAt: null`) beside the dated one rather than through an `OR`: the pages stay simple, and the fake client of the audit's finance proof knows both clauses as they are. A store with no live per-order rule has nothing a run could pay: no candidate is read, and the run's sentence still says how many delivered orders are waiting with no rule (one `count`) — that sentence is how the owner learns a rule is missing (the job's own comment, `:52-53`).
- The cost, said plainly: an order no rule pays is read again every night, and the worker is one serial loop (`src/lib/jobs/tick.ts:89-115`) that the health door reports dead once no 60-second job has written a run for 180 seconds (`src/lib/jobs/heartbeat.ts:58`). A night's run has to end well inside that; C-2's count says how many candidates a night reads on live. So an order no rule pays must cost a row of a page, not a transaction: read the store's live per-order rules once, read with each page the two seats `partiesOf` reads and `deliveredAt`, and open the transaction only where the exported `partiesOf` and `ruleFor` (`src/lib/commission.ts:129`, `:54`) find a rule for one of the order's seats. `accrueForOrder` does not change and decides again inside its transaction, so no amount moves; the screen is those same two functions over the same rules, never a second copy of the rule; and an order it leaves out is still counted as «no rule» in the run's sentence.
- If a night still cannot hold the read, the sweep is cut by a time budget and carries on the next night from a cursor kept in `SystemSetting` — a key/value row (`prisma/schema.prisma:5036`), where the worker already keeps what must outlive a restart (`src/lib/jobs/alerts.ts:119-128`), so it needs no migration. That cursor WRAPS to the start when it reaches the end: an order's id is a random uuid, and a cursor that only moved forward would never meet a new order whose id sorts before it. Taking this way changes the promise from «the same night» to «within one turn of the cursor», so it is taken with the owner's yes and the test of that line changes with it. Only a mark on each ORDER (a column) would be a migration; it stops at the coordinator and is not part of this step.
- `POST` of `src/app/api/finance/commission/route.ts`: the same read as the job through one shared helper — the same order, bound and screen, and the `source: { not: 'Legacy import' }` filter the job has and this door lacks. One press stays one short request: it stops at a ceiling of orders put through the transaction (today's 500, `:272`) and its answer says when candidates are left. The path that takes explicit `orderIds` does not change.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`admin/a-delivered-order-with-a-rule-is-paid-even-behind-500-that-have-none.test.ts`](proofs/admin/a-delivered-order-with-a-rule-is-paid-even-behind-500-that-have-none.test.ts.md) — A-068
- [`finance/the-nightly-accrual-reaches-every-delivered-order.test.ts`](proofs/finance/the-nightly-accrual-reaches-every-delivered-order.test.ts.md) — A-068

To write with the fix:

- The two proof files must pass. Both were written against today's read, so each fake client is taught what the new read asks for, and no assertion changes: the admin proof's world has no `commissionRule` table and its orders carry only an id — it gets one live per-order rule that starts before its orders, and a seat that rule pays on the order that must be paid; the finance proof's fake throws on a clause it does not know (`OR` among them), which the two sweeps above never send.
- «a second page is read when the first page writes nothing»; «1,200 candidates are all visited in one run».
- «nothing ends a store's sweep before its last page: the newest candidate is judged the same night»; «a delivered order whose `deliveredAt` is NULL is still judged»; «an order no rule pays opens no transaction, and the run's sentence still counts it»; «every order `accrueForOrder` would pay passes the screen»; «a store with no live rule reads no candidate and its sentence still says how many are waiting»; «one press of the manual door stops at its ceiling and says that more is left».

**What could break**

- The first run after the fix writes every entry that was missing: commission owed jumps once. This is why the owner sees the count first (D-02).
- The run's duration: every night reads the store's whole unpaid set and holds the only worker loop meanwhile; past 180 seconds the health door reports the worker dead (`src/lib/jobs/heartbeat.ts:58`). The screen keeps an unpaid order at the cost of a row, and C-2's count with the bound of D-02 says beforehand how long a night is.
- The screen must never be narrower than `accrueForOrder`: it is the same `partiesOf` and `ruleFor` over the same rules, and a test pins that every order `accrueForOrder` would pay passes it.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/lib/commission-settled-promotion.test.ts`
- `src/app/api/finance/commission/screen-and-door-agree.test.ts`
- `src/lib/jobs/a-bench-earns-no-period-commission.test.ts`
- `src/lib/commission.test.ts`
- `src/lib/the-commission-invariants.test.ts`

62 existing test files import or read the 3 source files this step names; the closest:

- `src/lib/a-new-member-of-staff-opens-on-clean.test.ts`
- `src/lib/a-return-counts-every-piece.test.ts`
- `src/lib/all-means-all.test.ts`
- `src/lib/analytics-cost-allocation.test.ts`
- `src/lib/legacy-take-back.test.ts`
- `src/lib/order-rates.test.ts`
- `src/lib/parcel-swap.test.ts`
- `src/lib/partner-statement.test.ts`
- `src/lib/the-commission-goes-to-the-confirmer.test.ts`
- `src/lib/the-profit-can-be-asked-for-a-span-of-days.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-068](findings/finance.md#a-068). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-07: The commission accrual reaches every delivered order

Closes A-068 of docs/audit/2026-12-oms-audit/01-findings.md (step F-07 of 02-fix-plan.md).

**What must work**
- Once more than 500 delivered orders exist that no rule pays, the newer delivered orders that a rule does pay still get their entry the same night.
- The manual «احتسب» on the commission screen reads the same set as the job, a bounded number in one press, and says when more is left.

**Tests** (each fails before the change and passes after it)
- the audit's proof `admin/a-delivered-order-with-a-rule-is-paid-even-behind-500-that-have-none.test.ts`, copied into src/ beside the code it tests
- the audit's proof `finance/the-nightly-accrual-reaches-every-delivered-order.test.ts`, copied into src/ beside the code it tests
- The two proof files must pass. Both were written against today's read, so each fake client is taught what the new read asks for, and no assertion changes: the admin proof's world has no `commissionRule` table and its orders carry only an id — it gets one live per-order rule that starts before its orders, and a seat that rule pays on the order that must be paid; the finance proof's fake throws on a clause it does not know (`OR` among them), which the two sweeps above never send.
- «a second page is read when the first page writes nothing»; «1,200 candidates are all visited in one run».
- «nothing ends a store's sweep before its last page: the newest candidate is judged the same night»; «a delivered order whose `deliveredAt` is NULL is still judged»; «an order no rule pays opens no transaction, and the run's sentence still counts it»; «every order `accrueForOrder` would pay passes the screen»; «a store with no live rule reads no candidate and its sentence still says how many are waiting»; «one press of the manual door stops at its ceiling and says that more is left».
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- A store with no live per-order rule: no candidate is read, and the run's sentence still says how many are waiting.
- An order delivered before the rule's `effectiveFrom`.
- «تراجع عن التسليم» between two pages (RV2219's undo race tests).
- Legacy-import orders are skipped at both doors.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- a money figure is on this step's path: the owner's written yes is quoted in the PR, and the PR shows the figure before and after on one example
- open questions of 03-decisions-for-ahmad.md answered first: D-02, C-2
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-08"></a>
### F-08 — A page acts for the store it was drawn for

| | |
|---|---|
| Closes | [A-123](findings/security.md#a-123) (عالي) |
| Risk | medium — it touches the shared request wrapper and the shared context reader; an absent header must keep today's behaviour |
| Migration | no |
| Money | no (it prevents a wrong-store write) |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no (app and bearer callers send no header and are untouched) |
| Owner first | nothing — it can start now |
| After | no earlier step |

**Findings closed**

- [A-123](findings/security.md#a-123) — عالي — The chosen store is one cookie for the whole browser: a second tab keeps the old store's name and currency while every read and every write goes to the other store — «احفظ» in the rules editor writes store A's whole draft as store B's rules

**The rule the system must follow**

A request says which store its screen was drawn for, and the server refuses when the browser's store cookie disagrees: a page acts for the store it was drawn for, or not at all.

**Code change**

- The shell puts the layout's `storeId` in a header (`X-Zaki-Store`) on the `apiFetch` / `apiJson` wrapper; plain `fetch` calls of screens that write move to the wrapper.
- `requireContext()` compares the header with the cookie and answers 409 (`STORE_CHANGED`); an absent header keeps today's behaviour (apps, jobs, bearer callers).
- `apiFetch` turns that answer into one sentence — «تغيّر المتجر في نافذة أخرى» — with a reload button; the shell re-reads `/api/context` on `visibilitychange` and reloads when the selection differs.
- The rules door: `door.ts` sends `storeId: snapshot.storeId` on save / check / revert / one-off; its `route.ts` accepts an optional `storeId` in the bodies and answers `409 STORE_MOVED` on a mismatch (absent = today); `useEngineEditor.save` shows the refusal and keeps the draft.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`rules/a-draft-read-in-one-store-is-never-saved-into-another.test.tsx`](proofs/rules/a-draft-read-in-one-store-is-never-saved-into-another.test.tsx.md) — A-123

Scripts and outputs of the audit to run again on the branch (local copy only):

- [`runtime/two-tabs.mjs`](proofs/runtime/two-tabs.mjs.md) — A-123

To write with the fix:

- The rules proof file must pass («احفظ» does not write the draft of store A into store B).
- Route test: cookie = store B, header = store A → 409 and nothing written; absent header → as today.
- jsdom test: `apiFetch` shows the sentence on that answer; shell test: focus with a different selection → the notice.
- `proofs/runtime/two-tabs.mjs.md` re-run: the old tab's write is refused.

**What could break**

- Every write of every screen passes through the wrapper: a screen that still calls plain `fetch` keeps today's behaviour (not worse), so the sweep can be finished screen by screen.
- A false 409 if the shell's `storeId` and the cookie can differ legitimately — the route test for «no store chosen» must cover it.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/app/api/a-store-reads-its-own.test.ts`

900 existing test files import or read the 12 source files this step names; the closest:

- `src/components/shell/the-sign-in-door-wears-the-kit.test.tsx`
- `src/components/orders/the-price-boxes-and-their-doors-agree.test.tsx`
- `src/app/api/growth/campaigns/the-campaign-doors-ask-their-own-key.test.ts`
- `src/app/api/orders/a-file-is-not-a-row.test.ts`
- `src/app/api/orders/a-repeat-order-is-flagged-not-refused.test.ts`
- `src/app/api/orders/ai-intake/an-offer-pasted-is-the-offer-typed.test.ts`
- `src/app/api/orders/an-agent-types-and-confirms-in-one-go.test.ts`
- `src/app/api/orders/an-order-is-priced-the-same-whoever-types-it.test.ts`
- `src/app/api/orders/her-order-opens-and-a-colleagues-does-not.test.ts`
- `src/app/api/orders/late-filter.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-123](findings/security.md#a-123). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-08: A page acts for the store it was drawn for

Closes A-123 of docs/audit/2026-12-oms-audit/01-findings.md (step F-08 of 02-fix-plan.md).

**What must work**
- With two tabs on two stores, a write from the tab that shows the old store is refused with a sentence and a reload button; nothing is written in the other store.
- A tab that comes back to the front after the store changed elsewhere says so before she acts.
- The rules editor never saves a draft read in one store into another.

**Tests** (each fails before the change and passes after it)
- the audit's proof `rules/a-draft-read-in-one-store-is-never-saved-into-another.test.tsx`, copied into src/ beside the code it tests
- The rules proof file must pass («احفظ» does not write the draft of store A into store B).
- Route test: cookie = store B, header = store A → 409 and nothing written; absent header → as today.
- jsdom test: `apiFetch` shows the sentence on that answer; shell test: focus with a different selection → the notice.
- `proofs/runtime/two-tabs.mjs.md` re-run: the old tab's write is refused.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- Requests without the header (the «Zaki Orders» app, jobs, webhooks, bearer callers) behave exactly as today.
- Reads: the header is sent on writes at least; a read under the wrong store is caught by the `visibilitychange` re-read.
- The super admin with no store chosen.
- A store switch in the SAME tab (the page reloads by itself today).

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-09"></a>
### F-09 — A background refresh never overwrites what is being typed

| | |
|---|---|
| Closes | [A-112](findings/admin.md#a-112) (عالي) |
| Risk | low — seven screens, one hook option |
| Migration | no |
| Money | no |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | nothing — it can start now |
| After | no earlier step |
| Whose paths | storefront (the six store screens are the storefront overhaul's paths — that part of the step is done on its branch or with its agreement; the AI settings screen is not) |

**Findings closed**

- [A-112](findings/admin.md#a-112) — عالي — Coming back to the tab — or saving a neighbouring card — wipes everything typed and not saved: «الذكاء الاصطناعي والنصوص» and the store's design screens

**The rule the system must follow**

A background read may refresh what is shown, never what is being edited: a screen with unsaved edits is paused until they are saved or discarded.

**Code change**

- `AiSettingsScreen`: keep `saved` and `draft` apart; on reload update only the keys whose draft equals the previous saved value; pass `{ enabled: !dirty }` to `useLiveRefresh`; `AiSpendCapCard.onSaved` refreshes only `spendCap` / `usage`.
- The six store screens: pass `enabled: !dirty` to `useLiveRefresh` (precedent: `src/components/screens/ProductBarcodesScreen.tsx:46`, `useLiveRefresh(load, { enabled: !open })`), or one new hook option (`pauseWhile: () => boolean`, read inside `run('return')`); stop flipping `loading` to true on a re-read so the editor is not unmounted (`StoreThemeScreen` already computes `dirty`, `:245`).

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`admin/the-ai-screen-keeps-what-is-typed-when-the-window-comes-back.test.tsx`](proofs/admin/the-ai-screen-keeps-what-is-typed-when-the-window-comes-back.test.tsx.md) — A-112
- [`storefront/unsaved-store-edits-survive-returning-to-the-tab.test.tsx`](proofs/storefront/unsaved-store-edits-survive-returning-to-the-tab.test.tsx.md) — A-112

To write with the fix:

- The two proof files must pass.
- «احفظ السقف» with a dirty prompt keeps the prompt.

**What could break**

- A paused editor no longer sees another person's save while it is dirty.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/hooks/useLiveRefresh.test.tsx`
- `src/components/screens/the-ai-screen-keeps-what-it-shows.test.tsx`
- `src/components/screens/the-ai-screen-is-on-the-kit.test.tsx`

124 existing test files import or read the 5 source files this step names; the closest:

- `src/lib/a-shop-is-two-entries.test.ts`
- `src/components/screens/the-owners-server-has-its-own-test.test.tsx`
- `src/components/settings/the-sensitive-buttons-ask-their-own-key.test.tsx`
- `src/components/screens/the-checkout-tab-is-the-sellers-to-arrange.test.tsx`
- `src/components/confirmation/a-too-fast-pull-says-so.test.tsx`
- `src/components/confirmation/queue/the-queue-screen-opens-one-basket-a-page-at-a-time.test.tsx`
- `src/components/confirmation/the-order-she-holds-opens-on-her-desk.test.tsx`
- `src/components/confirmation/the-pull-panel-says-new-and-returned-apart.test.tsx`
- `src/components/confirmation/the-pull-panel-says-the-plans-four.test.tsx`
- `src/components/confirmation/the-pull-panel-says-the-returns-modes-truth.test.tsx`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-112](findings/admin.md#a-112). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-09: A background refresh never overwrites what is being typed

Closes A-112 of docs/audit/2026-12-oms-audit/01-findings.md (step F-09 of 02-fix-plan.md).

**What must work**
- Coming back to the tab with unsaved typing in «الذكاء الاصطناعي والنصوص» or in the store's design screens keeps what was typed.
- Saving a neighbouring card («احفظ السقف») does not wipe the other cards' drafts.

**Tests** (each fails before the change and passes after it)
- the audit's proof `admin/the-ai-screen-keeps-what-is-typed-when-the-window-comes-back.test.tsx`, copied into src/ beside the code it tests
- the audit's proof `storefront/unsaved-store-edits-survive-returning-to-the-tab.test.tsx`, copied into src/ beside the code it tests
- The two proof files must pass.
- «احفظ السقف» with a dirty prompt keeps the prompt.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- A clean screen still refreshes on return.
- A key deleted by another admin stays shown until the next clean reload.
- Two people editing the same settings: the later save still wins — that is F-46.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- paths of the storefront overhaul are changed only on its branch or with its owner's agreement, quoted in the PR
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-10"></a>
### F-10 — An edit of the lines re-derives what the order promises

| | |
|---|---|
| Closes | [A-007](findings/orders.md#a-007) (عالي) |
| Risk | high — the order's total can change (delivery added or not); its own PR, reviewed by the owner |
| Migration | no |
| Money | YES (the total after an edit; fixed blocker «money arithmetic changed» — the owner's yes first) |
| Stock | YES (the gift units) |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | [D-03](03-decisions-for-ahmad.md#d-03) |
| After | F-01, F-02 (the form that sends the edit) |

**Findings closed**

- [A-007](findings/orders.md#a-007) — عالي — After an edit of the lines the order keeps the OLD offer and the OLD «السعر شامل التوصيل» (the delivery fee is added to an offer that includes it, or not added to one that does not) — and the old gift count and cost estimate

**The rule the system must follow**

The offer an order carries is the offer of its lines. After an edit of the lines, the offer, «السعر شامل التوصيل», the gift and the cost estimate are those of the new lines — or, if the owner rules that the first promise stands, the screen says which promise the order keeps.

**Code change**

- If «re-bind» (D-03): `OrderLinesCard.save` sends `offerId` per line; the `PATCH` item schema of `src/app/api/orders/[id]/route.ts` accepts it; `src/lib/order-line-edit.ts` / the PATCH door re-derive `offerId`, `priceIncludesDelivery` (through `offersSayDeliveryIncluded` + the store policy) and the gift from the bound offer, inside the same transaction; totals go through `computeCod` as today.
- The direct path runs the two writes of the `lineApply` block too (`freeQuantity`, the cost estimate), and clears `offerId` when the lines no longer match it.
- A confirmed order's edit goes through change requests (`order-line-apply.ts`) and carries the same fields.

**Tests that must fail before and pass after**

Scripts and outputs of the audit to run again on the branch (local copy only):

- [`runtime/l4b.mjs`](proofs/runtime/l4b.mjs.md) — A-007

To write with the fix:

- `src/app/api/orders/[id]/the-offer-follows-the-lines-edit.test.ts` — the two cases of the finding (an offer that includes delivery replaced by one that does not, and the reverse).
- Route tests «a direct lines save rewrites freeQuantity and the cost»; «offerId is cleared when the count leaves the offer».
- `proofs/runtime/l4b.mjs.md` re-run.

**What could break**

- Money arithmetic on every lines edit. The money guards and the offer-price tests must stay green without being edited.
- The waybill and the courier count the pieces from the lines already — unchanged.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/lib/an-offer-price-has-one-door.test.ts`
- `src/app/api/orders/multi-line.test.ts`
- `src/components/orders/order-lines-stored-total.test.tsx`
- `src/components/orders/a-changed-count-on-a-confirmed-order-asks-for-the-price.test.tsx`

146 existing test files import or read the 6 source files this step names; the closest:

- `src/components/orders/the-line-price-follows-the-quantity.test.tsx`
- `src/components/orders/a-refused-call-or-lock-is-said.test.tsx`
- `src/components/orders/the-arrows-are-not-drawn-greyed.test.tsx`
- `src/components/orders/the-cost-panel-follows-the-finance-key.test.tsx`
- `src/components/orders/the-order-cards-fit-a-phone.test.tsx`
- `src/components/orders/the-order-sheet-reads-in-phone-order.test.tsx`
- `src/components/orders/the-sheet-asks-nothing-on-an-open-trolley.test.tsx`
- `src/components/orders/the-sheet-offers-the-delivery-box-while-the-parcel-is-here.test.tsx`
- `src/components/orders/the-sheet-says-who-holds-the-order.test.tsx`
- `src/app/api/orders/[id]/the-preview-and-the-save-agree.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-007](findings/orders.md#a-007). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-10: An edit of the lines re-derives what the order promises

Closes A-007 of docs/audit/2026-12-oms-audit/01-findings.md (step F-10 of 02-fix-plan.md).

**What must work**
- After «حفظ» of an edit that changes the offer, the order's offer name, «السعر شامل التوصيل», gift count and total are those of the new lines.
- The total printed on the screen before the press equals the total the server stores.
- A change request applied to a confirmed order ends in the same state as the direct edit.

**Tests** (each fails before the change and passes after it)
- `src/app/api/orders/[id]/the-offer-follows-the-lines-edit.test.ts` — the two cases of the finding (an offer that includes delivery replaced by one that does not, and the reverse).
- Route tests «a direct lines save rewrites freeQuantity and the cost»; «offerId is cleared when the count leaves the offer».
- `proofs/runtime/l4b.mjs.md` re-run.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- Lines that match no offer («بلا عرض — سعر مباشر»): `offerId` cleared; the delivery policy of the store applies.
- The gift when the count goes down (the owner's rule of 21/10 keeps the product's gift on the direct path — say in the PR whether D-03 changes it).
- A JOD store (three decimals).
- An order already batched: the edit is shut today and stays shut.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- a money figure is on this step's path: the owner's written yes is quoted in the PR, and the PR shows the figure before and after on one example
- open questions of 03-decisions-for-ahmad.md answered first: D-03
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-11"></a>
### F-11 — The staff order door: own-store products, a ruled price, no zero by omission

| | |
|---|---|
| Closes | [A-008](findings/orders.md#a-008) (عالي) · [A-009](findings/orders.md#a-009) (عالي) · [A-092](findings/intake.md#a-092) (متوسط) |
| Risk | high — the door that creates orders by hand; its own PR, reviewed by the owner |
| Migration | no |
| Money | YES (which price a new order may carry) |
| Stock | YES (which store's product is reserved) |
| Customer data | no |
| Order creation | YES (fixed blocker — the owner's yes first) |
| Published contract | no change of shape (the systems door answers 422 where it answered 201 for a worthless order: an existing code, the envelope's list does not grow) |
| Owner first | [D-04](03-decisions-for-ahmad.md#d-04) · [D-05](03-decisions-for-ahmad.md#d-05) |
| After | no earlier step |

**Findings closed**

- [A-008](findings/orders.md#a-008) — عالي — The manual order door accepts any price, zero included, with no price key and no alert
- [A-009](findings/orders.md#a-009) — عالي — The staff order door takes a product of ANOTHER store: a Syrian order is created on a Jordanian product
- [A-092](findings/intake.md#a-092) — متوسط — the systems door takes an order whose goods are worth nothing

**The rule the system must follow**

An order's lines are products of the order's store; a new order's price is the offer's unless the creator may change prices; zero is never a price by omission; one zero-value refusal at every outside door.

**Code change**

- `src/app/api/orders/route.ts:408`: `where: { id: { in: productIds }, ...inStore(companyId, storeId) }` and the 404 sentence; the same check in the offers lookup of that door, and in `PATCH /api/orders/[id]` when a line changes product. `inStore` keeps whatever rule the product LIST uses for products with no store.
- Price (after D-04): refuse a line with an offer whose total differs from `offer.sellingPrice` (and a line with no offer below the catalogue price) unless `can(user, 'orders.change_price')`; refuse a missing price in the shorthand instead of `?? 0`.
- `discount-alerts/route.ts`: also list orders whose goods total is below their offers' (a computed «خصم بالسعر»).
- `createSystemOrder` (`src/lib/v1/order-intake.ts`), after `computeCod`: `if (cod.subtotal <= 0) throw new V1Fault(422, V1_CODE.PRODUCT_UNKNOWN, …)` — the code and sentence already used at `:366` (after D-05).

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`intake/an-order-worth-nothing-is-not-taken-at-the-systems-door.test.ts`](proofs/intake/an-order-worth-nothing-is-not-taken-at-the-systems-door.test.ts.md) — A-092

Scripts and outputs of the audit to run again on the branch (local copy only):

- [`runtime/l1-l4.mjs`](proofs/runtime/l1-l4.mjs.md) — A-008
- [`runtime/scenario-notes`](proofs/runtime/scenario-notes.md) — A-009

To write with the fix:

- Route test «a product of another store is refused before anything is written» + its control (own store → 200).
- Route tests for the three price bodies of the finding, per role (with and without `orders.change_price`).
- The intake proof file must pass (an order worth nothing is not taken at the systems door).

**What could break**

- Order creation by hand: a seller who prices freely today is refused until she holds the key (D-04 decides).
- System 7 receives a 422 where it received a 201 for a worthless order.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/app/api/a-store-reads-its-own.test.ts`
- `src/app/api/orders/multi-line.test.ts`
- `src/lib/v1/the-systems-door.test.ts`
- `src/lib/v1/a-bundle-above-its-base-is-still-honoured.test.ts`

136 existing test files import or read the 9 source files this step names; the closest:

- `src/lib/a-column-has-one-rule.test.ts`
- `src/lib/an-order-is-costed-from-one-place.test.ts`
- `src/lib/v1/the-five-doors.test.ts`
- `src/lib/v1/a-hidden-offer-is-named-never-matched.test.ts`
- `src/app/api/orders/her-order-opens-and-a-colleagues-does-not.test.ts`
- `src/app/api/orders/money-and-customers-stay-with-their-keys.test.ts`
- `src/lib/delivery-inclusive-doors.test.ts`
- `src/lib/every-money-writer-is-known.test.ts`
- `src/lib/public-order-discount.test.ts`
- `src/lib/the-customer-invariants.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-008](findings/orders.md#a-008) · [A-009](findings/orders.md#a-009) · [A-092](findings/intake.md#a-092). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-11: The staff order door: own-store products, a ruled price, no zero by omission

Closes A-008, A-009, A-092 of docs/audit/2026-12-oms-audit/01-findings.md (step F-11 of 02-fix-plan.md).

**What must work**
- `POST /api/orders` with a product of another store answers 404 and writes nothing.
- A moderator without the price key cannot create an order under the offer's price; a holder of the key can, and the order shows in «تنبيهات الخصم».
- A body with no price is refused, not priced 0.
- `/api/v1/orders` refuses an order whose goods are worth nothing with 422.

**Tests** (each fails before the change and passes after it)
- the audit's proof `intake/an-order-worth-nothing-is-not-taken-at-the-systems-door.test.ts`, copied into src/ beside the code it tests
- Route test «a product of another store is refused before anything is written» + its control (own store → 200).
- Route tests for the three price bodies of the finding, per role (with and without `orders.change_price`).
- The intake proof file must pass (an order worth nothing is not taken at the systems door).
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- Products with `storeId` null (100 in the seed; older rows on live): same visibility as the product list.
- A gift line priced 0 inside an order that has value: allowed.
- The importers, Telegram and the public doors use other doors and are not touched.
- A bundle above its base (`a-bundle-above-its-base-is-still-honoured.test.ts`).

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- order creation is on this step's path: the owner's written yes is quoted in the PR before review
- a money figure is on this step's path: the owner's written yes is quoted in the PR, and the PR shows the figure before and after on one example
- open questions of 03-decisions-for-ahmad.md answered first: D-04, D-05
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-12"></a>
### F-12 — The walls on the doors that take an id: the store and the cost key

| | |
|---|---|
| Closes | [A-124](findings/security.md#a-124) (عالي) · [A-125](findings/security.md#a-125) (عالي) · [A-126](findings/security.md#a-126) (عالي) · [A-062](findings/inventory.md#a-062) (متوسط) · [A-130](findings/security.md#a-130) (منخفض) |
| Risk | medium — eight plus doors narrow what they accept; rows with no store need their rule first |
| Migration | no (the columns and indexes exist) |
| Money | protects (wallets and courier fees can no longer be edited from another store; no arithmetic) |
| Stock | no |
| Customer data | protects (it narrows who reads landing conversations — fewer names and phones on the wire) |
| Order creation | no |
| Published contract | no |
| Owner first | [D-06](03-decisions-for-ahmad.md#d-06) · [D-07](03-decisions-for-ahmad.md#d-07) · [D-08](03-decisions-for-ahmad.md#d-08) |
| After | no earlier step |

**Findings closed**

- [A-124](findings/security.md#a-124) — عالي — «رسائل اللاندينج»: the staff doors list and answer the conversations of every store and country of the company; the store she stands in is never asked
- [A-125](findings/security.md#a-125) — عالي — A wallet of another store is renamed, switched off, deleted (while nothing has passed through it) and given an opening count by its id
- [A-126](findings/security.md#a-126) — عالي — A courier of another store — or one switched off — is accepted by its id on eight doors: its fees are changed, and this store's orders, batches and statements are tied to it
- [A-062](findings/inventory.md#a-062) — متوسط — `GET /api/production` sends the cost of every batch to a holder of `production.view` who does not hold `costs.view`
- [A-130](findings/security.md#a-130) — منخفض — `PATCH /api/reviews/[id]` is fenced by the company, not the store: a supervisor of one store publishes or hides a review of another store if she knows its id

**The rule the system must follow**

Whoever does not see a row does not write it: every door that takes an id finds the row inside the caller's store, and the cost key is one key for every door.

**Code change**

- Landing chats (A-124): the five staff doors take `requireContext()`; the six functions of `src/lib/inbox/landing-threads.ts` (`listLandingThreads` · `unreadLandingThreads` · `readLandingThread` · `replyAsStaff` · `setLandingBotPaused` · `markLandingThreadRead`) put the scope in their `where` from one helper; the notification at `src/lib/v1/landing-chat-inbox.ts:225` takes `storeId`. The rule for threads with no store is decided first (D-06).
- Wallets (A-125): `wallets/[id]/route.ts` (PATCH · DELETE), `opening-count/route.ts`, `image/route.ts` find the wallet with the `walletOf` already used at `movements/route.ts:53`. The written exception stays (RV156): transfers and commission payouts see the company's wallets.
- Couriers (A-126): the eight doors and the export use `where: { id, ...courierScope(companyId, storeId) }` plus `isActive` at the writers; the list at `src/app/api/orders/shipping/performance/route.ts:46` uses `courierScope`. Reads of old orders that carry a courier of another scope stay readable (`orders/[id]/route.ts:1632`, `shipping-batches/[id]/route.ts:348`).
- Reviews (A-130): `reviews/[id]/route.ts` takes `storeId` from `requireContext()`; `publishReview` / `hideReview` add it to their `findFirst`.
- Cost (A-062): `production/route.ts GET`: `const showCost = maySeeCost(user)`; when false drop the cost columns and `costLines` from every batch (and from the folded rows of `foldSplitRows`) and send `seesCost: false`; `ManufacturingScreen.tsx` draws the cost columns and «عدّل الكلفة» only with `seesCost`.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`security/landing-chats-staff-door-ignores-the-store.test.ts`](proofs/security/landing-chats-staff-door-ignores-the-store.test.ts.md) — A-124
- [`security/a-wallet-is-edited-and-stopped-from-another-store.test.ts`](proofs/security/a-wallet-is-edited-and-stopped-from-another-store.test.ts.md) — A-125
- [`security/a-courier-of-another-store-is-used-by-its-id.test.ts`](proofs/security/a-courier-of-another-store-is-used-by-its-id.test.ts.md) — A-126
- [`shipping/a-shipment-is-made-only-with-a-courier-of-this-store.test.ts`](proofs/shipping/a-shipment-is-made-only-with-a-courier-of-this-store.test.ts.md) — A-126

Scripts and outputs of the audit to run again on the branch (local copy only):

- [`runtime/sec23.mjs`](proofs/runtime/sec23.mjs.md) — A-125

To write with the fix:

- The four proof files must pass (landing chats, the wallet, the courier — two files).
- One negative per courier door; the same question for the wallet's count and image; «a review of another store answers 404 and is not written»; «a holder of production.view without costs.view receives no cost field from GET /api/production».
- `proofs/runtime/sec23.mjs.md` re-run: refused.

**What could break**

- People who worked across stores through these doors lose that way — D-06 and D-07 say whether that is wanted.
- The manufacturing screen grades a batch by its cost: it needs a «cost not shown» state.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/lib/v1/the-landing-chat-inbox.test.ts`
- `src/lib/couriers/scope.test.ts`
- `src/app/api/a-store-reads-its-own.test.ts`

240 existing test files import or read the 29 source files this step names; the closest:

- `src/lib/a-review-is-not-a-slogan.test.ts`
- `src/app/api/ops/shipments/a-trolley-leaves-from-one-warehouse.test.ts`
- `src/app/api/ops/a-bench-order-never-reaches-a-courier.test.ts`
- `src/app/api/ops/shipments/export/the-file-of-the-ready-tab-leaves-the-postponed-out.test.ts`
- `src/lib/acceptance.test.ts`
- `src/lib/the-parcel-says-what-is-in-it-and-where-it-goes.test.ts`
- `src/app/api/ops/a-stale-list-cannot-rebatch.test.ts`
- `src/app/api/ops/the-shipping-lists-offer-their-warehouses.test.ts`
- `src/components/the-form-and-the-door-agree.test.tsx`
- `src/lib/delivery-attempts.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-124](findings/security.md#a-124) · [A-125](findings/security.md#a-125) · [A-126](findings/security.md#a-126) · [A-062](findings/inventory.md#a-062) · [A-130](findings/security.md#a-130). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-12: The walls on the doors that take an id: the store and the cost key

Closes A-124, A-125, A-126, A-062, A-130 of docs/audit/2026-12-oms-audit/01-findings.md (step F-12 of 02-fix-plan.md).

**What must work**
- An employee of one store cannot list, read or answer a landing conversation of another store (per D-06).
- A wallet of another store cannot be renamed, stopped, deleted or counted by its id (per D-07); transfers and commission payouts still see the company's wallets.
- A courier of another store, or one switched off, is refused on the eight doors; old orders still show their courier.
- A review of another store cannot be published or hidden.
- `GET /api/production` sends no cost to whoever lacks `costs.view` (per D-08).

**Tests** (each fails before the change and passes after it)
- the audit's proof `security/landing-chats-staff-door-ignores-the-store.test.ts`, copied into src/ beside the code it tests
- the audit's proof `security/a-wallet-is-edited-and-stopped-from-another-store.test.ts`, copied into src/ beside the code it tests
- the audit's proof `security/a-courier-of-another-store-is-used-by-its-id.test.ts`, copied into src/ beside the code it tests
- the audit's proof `shipping/a-shipment-is-made-only-with-a-courier-of-this-store.test.ts`, copied into src/ beside the code it tests
- The four proof files must pass (landing chats, the wallet, the courier — two files).
- One negative per courier door; the same question for the wallet's count and image; «a review of another store answers 404 and is not written»; «a holder of production.view without costs.view receives no cost field from GET /api/production».
- `proofs/runtime/sec23.mjs.md` re-run: refused.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- Rows with no store (`storeId` null): landing threads, wallets — the owner must still be able to house them.
- The unread counter of «رسائل اللاندينج» changes for people who saw every store.
- An order imported with a courier that is not housed in its store.
- The owner standing in «كل المتاجر».

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- open questions of 03-decisions-for-ahmad.md answered first: D-06, D-07, D-08
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-13"></a>
### F-13 — The desk («شغلي»): her own writes do not race, and a refusal is news

| | |
|---|---|
| Closes | [A-022](findings/confirmation.md#a-022) (عالي) · [A-025](findings/confirmation.md#a-025) (متوسط) · [A-026](findings/confirmation.md#a-026) (متوسط) · [A-027](findings/confirmation.md#a-027) (متوسط) |
| Risk | medium — the daily screen of the confirmation girls; one more round-trip when a save is in flight |
| Migration | no |
| Money | no |
| Stock | no |
| Customer data | no (nothing new leaves) |
| Order creation | no |
| Published contract | no |
| Owner first | nothing — it can start now |
| After | no earlier step |

**Findings closed**

- [A-022](findings/confirmation.md#a-022) — عالي — Her own autosave and her own outcome press race on one version: the typed field is lost silently, or the outcome is refused «عدّله شخص آخر»
- [A-025](findings/confirmation.md#a-025) — متوسط — «تأجيل» / «متابعة» / «العميل رفض»: the panel closes before the door answers, so a refusal throws away what she chose
- [A-026](findings/confirmation.md#a-026) — متوسط — The «تعديل الطلب» panel follows her to the next order, even one whose edit is shut
- [A-027](findings/confirmation.md#a-027) — متوسط — An order that is no longer hers stays on her screen: a refused press does not re-read the desk, and the desk has no timer

**The rule the system must follow**

Per order the desk keeps ONE chain of writes: a field save and an outcome are links of it, each sent after the previous answered and with the version that answer carries. A panel closes on success; per-order state resets with the order; a refusal about holding or freshness re-reads the desk.

**Code change**

- `ConfirmationMineScreen.tsx`: a `pendingSaves` ref (orderId → promise) set by `editorFor.save` / `fieldEditorsFor.save` and awaited at the top of `act()`; take the new version from the PATCH answer (or `await load()` instead of `void load()`); word a 409 that follows her own save as her own.
- `InlineOrderEdit.tsx` / `AddressField.tsx`: flush on unmount instead of only `clearTimeout`.
- `OutcomeButtons.tsx`: `onSchedule` / `onReject` return the promise of `act` and close on fulfilment; `submitPostpone` / `submitReject` close the dialog in `after`.
- `ShughliDesk.tsx › ordinaryCard`: `key={o.id}` on `ActiveOrderCard`; draw `{editing && editor}` only when the toggle is enabled; `editorFor.save` passes the door's `errorAr` through.
- `act()`: in `catch`, for `NOT_HELD` / `VERSION_CONFLICT` / `INVALID_TRANSITION` or status 403 / 404 / 409, `await load()` and keep the sentence.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`confirmation/her-typing-and-her-outcome-on-the-desk.test.tsx`](proofs/confirmation/her-typing-and-her-outcome-on-the-desk.test.tsx.md) — A-022

To write with the fix:

- The proof file's six cases must pass (1 and 5 for the race, 2 for the panel, 4 for the closed dialog, 6 for the re-read).
- A twin of case 4 for the rejection.

**What could break**

- An outcome press is slower by one round-trip when a save is in flight.
- One more read of a heavy door on a refusal (its weight is A-028, F-48).

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/components/screens/confirmation/shughli/the-grouped-buttons-keep-the-gates.test.ts`
- `src/components/screens/shughli-the-agents-screen.test.tsx`
- `src/components/screens/confirmation/the-card-says-its-case-and-lets-her-edit.test.tsx`

339 existing test files import or read the 10 source files this step names; the closest:

- `src/components/screens/the-desk-locks-a-no-answer-until-the-call-is-proven.test.tsx`
- `src/components/screens/a-cancel-on-my-desk-says-what-it-needs.test.tsx`
- `src/components/screens/a-confirmation-needs-the-governorate.test.tsx`
- `src/lib/winback-list-exits.test.ts`
- `src/app/api/orders/[id]/confirmation/a-confirmed-twin-stops-the-second-yes.test.ts`
- `src/app/api/orders/[id]/confirmation/a-date-on-a-result-is-a-postponement.test.ts`
- `src/components/screens/the-desk-asks-about-a-confirmed-twin.test.tsx`
- `src/components/screens/the-desk-prints-the-servers-plan-words.test.tsx`
- `src/components/screens/the-desk-says-a-closed-card-honestly.test.tsx`
- `src/components/screens/the-desk-says-one-counter.test.tsx`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-022](findings/confirmation.md#a-022) · [A-025](findings/confirmation.md#a-025) · [A-026](findings/confirmation.md#a-026) · [A-027](findings/confirmation.md#a-027). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-13: The desk («شغلي»): her own writes do not race, and a refusal is news

Closes A-022, A-025, A-026, A-027 of docs/audit/2026-12-oms-audit/01-findings.md (step F-13 of 02-fix-plan.md).

**What must work**
- A field she typed and an outcome she pressed right after are both saved, in order; neither is lost and neither is refused as «عدّله شخص آخر».
- «تأجيل» / «متابعة» / «العميل رفض»: the panel stays open with what she chose when the door refuses.
- The «تعديل الطلب» panel does not follow her to the next order.
- An order that is no longer hers leaves her screen at her first refused press.

**Tests** (each fails before the change and passes after it)
- the audit's proof `confirmation/her-typing-and-her-outcome-on-the-desk.test.tsx`, copied into src/ beside the code it tests
- The proof file's six cases must pass (1 and 5 for the race, 2 for the panel, 4 for the closed dialog, 6 for the re-read).
- A twin of case 4 for the rejection.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- She types and presses within the autosave delay.
- The card unmounts (next order) while a save is pending: the save is flushed, not dropped.
- A refusal on a slow line.
- 390px.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-14"></a>
### F-14 — A postponed order keeps its date

| | |
|---|---|
| Closes | [A-023](findings/confirmation.md#a-023) (عالي) · [A-024](findings/confirmation.md#a-024) (متوسط) |
| Risk | medium — whoever relied on «a released order is NEW» |
| Migration | no |
| Money | no |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | [D-09](03-decisions-for-ahmad.md#d-09) · [D-10](03-decisions-for-ahmad.md#d-10) |
| After | no earlier step |

**Findings closed**

- [A-023](findings/confirmation.md#a-023) — عالي — «رجّعه للطابور» / «للطابور» on «التوزيع» turns a postponed order into NEW: it is no longer «مؤجل» and the next pull can deal it before the customer's date
- [A-024](findings/confirmation.md#a-024) — متوسط — A postponement to today is sent as 10:00 of today: always refused after ten, although the date field offers today

**The rule the system must follow**

A release keeps the order's confirmation state when it is postponed, follow-up or no-answer — only an order in progress goes back to NEW; and the due moment of a postponement is its day at the preferred hour, never in the past.

**Code change**

- `src/app/api/orders/[id]/claim/route.ts` (DELETE): write the status conditionally (keep POSTPONED / FOLLOW_UP_REQUIRED / NO_ANSWER); or make `distribution/move` and `OrderJourney` use the postponed door for postponed orders. Whether a supervisor may return a postponed order BEFORE its date is D-09 (the postponed door refuses it today: `NOT_DUE`).
- `submitPostpone` (`ConfirmationMineScreen.tsx`): map `preferredTime` to an hour (`postpone-reasons.ts`); for today use `max(that hour, now + 1 h)`; compute «today» from the store's day (`serverNow` + the country's timezone) — the hour itself is D-10.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`confirmation/a-postponed-order-given-back-stays-postponed.test.ts`](proofs/confirmation/a-postponed-order-given-back-stays-postponed.test.ts.md) — A-023

To write with the fix:

- The proof file must pass (a postponed order given back stays postponed, with its date).
- Case 3 of the desk proof file (a postponement to today is accepted after ten).

**What could break**

- `applyQueueFilter 'available'` and a manager's claim by number assumed a released order is NEW; `the-owner-pulls-back-any-order.test.ts` pins only the 200 and the holder in the `where`.
- An evening hour moves when a postponed order surfaces.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/components/screens/shughli-the-agents-screen.test.tsx`

252 existing test files import or read the 11 source files this step names; the closest:

- `src/lib/winback-list-exits.test.ts`
- `src/app/api/confirmation/distribution/move/route.test.ts`
- `src/components/screens/the-desk-locks-a-no-answer-until-the-call-is-proven.test.tsx`
- `src/components/screens/a-cancel-on-my-desk-says-what-it-needs.test.tsx`
- `src/components/screens/the-desk-lists-show-the-order.test.tsx`
- `src/app/api/orders/[id]/confirmation/a-confirmed-twin-stops-the-second-yes.test.ts`
- `src/app/api/orders/[id]/confirmation/a-date-on-a-result-is-a-postponement.test.ts`
- `src/components/screens/confirmation/the-desk-tabs-and-the-done-list.test.tsx`
- `src/components/screens/the-desk-prints-the-servers-plan-words.test.tsx`
- `src/components/screens/the-desk-says-a-closed-card-honestly.test.tsx`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-023](findings/confirmation.md#a-023) · [A-024](findings/confirmation.md#a-024). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-14: A postponed order keeps its date

Closes A-023, A-024 of docs/audit/2026-12-oms-audit/01-findings.md (step F-14 of 02-fix-plan.md).

**What must work**
- «رجّعه للطابور» / «للطابور» on «التوزيع» leaves a postponed order postponed with the customer's date; the next pull does not deal it before its time.
- A postponement to today is accepted at any hour and falls due later today, not in the past.

**Tests** (each fails before the change and passes after it)
- the audit's proof `confirmation/a-postponed-order-given-back-stays-postponed.test.ts`, copied into src/ beside the code it tests
- The proof file must pass (a postponed order given back stays postponed, with its date).
- Case 3 of the desk proof file (a postponement to today is accepted after ten).
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- An order in progress released: NEW, as today.
- A no-answer order released: keeps its round.
- The store's day near midnight (00:00–03:00 UTC offset).
- The no-answer plan's own dates read `nextFollowUpAt`.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- open questions of 03-decisions-for-ahmad.md answered first: D-09, D-10
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-15"></a>
### F-15 — The rules editor saves only what it owns, and never over what it did not read

| | |
|---|---|
| Closes | [A-032](findings/rules.md#a-032) (عالي) · [A-033](findings/rules.md#a-033) (عالي) · [A-034](findings/rules.md#a-034) (عالي) · [A-035](findings/rules.md#a-035) (متوسط) · [A-040](findings/rules.md#a-040) (متوسط) |
| Risk | medium — the engine's document door; win-back switches are involved |
| Migration | no |
| Money | no |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | [D-11](03-decisions-for-ahmad.md#d-11) (only for the stale-save refusal; the rest needs no ruling) |
| After | no earlier step |

**Findings closed**

- [A-032](findings/rules.md#a-032) — عالي — «احفظ» in the editor silently puts back a switch that was flipped after the page was read
- [A-033](findings/rules.md#a-033) — عالي — `confirmation.rules_edit` alone moves the win-back and editor switches through the document door
- [A-034](findings/rules.md#a-034) — عالي — «ابدأ تجربة» then «احفظ»: the experiment and its day rules are erased; a cancelled one comes back RUNNING
- [A-035](findings/rules.md#a-035) — متوسط — «حمّل القواعد الافتراضية» throws away the unsaved draft without a word
- [A-040](findings/rules.md#a-040) — متوسط — typing below the engine draft is lost on «بسيط ⇄ محترف», on closing the drawer, on a turned phone, on leaving

**The rule the system must follow**

The document door writes rules, plans and assignments; every switch stored survives any save; a press that writes the stored document is refused while the draft is dirty; a region holding unsaved typing is hidden, not unmounted.

**Code change**

- `src/lib/confirmation-center/rules-engine/storage.ts › writeEngine` (`:331`): carry `winback`, `editor` and `experiments` from `latest` the way it carries `enabled`; the `check` path judges the same document.
- `EngineEditorMount` gives `AnalysisCards` / `ExperimentCard` the editor: refuse start / cancel while `editor.dirty` with `DIRTY_FIRST_AR`, then `editor.reload()`.
- `useStart` / `StartCard` read `editor.dirty` and show `DIRTY_FIRST_AR` instead of the confirm.
- `RulesEditorShell`: keep both bodies mounted and toggle `hidden` (as `PhoneRegions` does); `StoreSettingsDrawer`: mount on first open, then `hidden`; `RuleBuilderCard`: ask before `LOAD` when `touched`; a `beforeunload` listener while the engine draft or the centre draft is dirty.
- Only with D-11 = «refuse»: the save carries the `savedAt` it read and the door answers 409 when it moved (the draft is kept).

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`rules/a-document-save-must-not-move-the-winback-or-editor-switches.test.ts`](proofs/rules/a-document-save-must-not-move-the-winback-or-editor-switches.test.ts.md) — A-032 · A-033
- [`rules/an-experiment-started-beside-the-draft-outlives-the-next-save.test.ts`](proofs/rules/an-experiment-started-beside-the-draft-outlives-the-next-save.test.ts.md) — A-034
- [`rules/the-ready-rules-do-not-throw-away-what-she-has-not-saved.test.tsx`](proofs/rules/the-ready-rules-do-not-throw-away-what-she-has-not-saved.test.tsx.md) — A-035
- [`rules/what-she-typed-survives-the-mode-switch-the-drawer-and-a-turned-phone.test.tsx`](proofs/rules/what-she-typed-survives-the-mode-switch-the-drawer-and-a-turned-phone.test.tsx.md) — A-040

To write with the fix:

- The five proof files must pass.
- «a pending save keeps the switches»; with D-11: a hook test «a save with a stale savedAt is refused and the draft is kept» (it changes the pinned last-write-wins test `useEngineEditor.test.tsx:191`).

**What could break**

- A caller that relies on RESTORE to set a switch: none found (`installDefaults`, `revertEngine` and the editor all want them kept).
- With D-11 = «refuse», the second of two simultaneous savers is refused instead of winning.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/components/confirmation/rules-editor/shell/the-editor-opens-simple-and-one-region-at-a-time-on-a-phone.test.tsx`
- `src/components/confirmation/rules-editor/shell/the-pro-editor-fits-a-phone.test.ts`
- `src/app/api/settings/confirmation-center/rules-engine/the-engine-door-judges-before-it-keeps.test.ts`
- `src/app/api/settings/confirmation-center/rules-engine/the-winback-release-switch-door.test.ts`
- `src/app/api/settings/confirmation-center/rules-engine/the-switch-door-answers-what-get-says.test.ts`

159 existing test files import or read the 16 source files this step names; the closest:

- `src/app/api/confirmation/each-confirmation-door-asks-its-own-key.test.ts`
- `src/components/confirmation/rules-editor/shell/the-shell-hosts-every-control-of-the-old-page.test.tsx`
- `src/lib/confirmation-center/rules-engine/the-relative-schedule-counts-from-the-saved-day.test.ts`
- `src/components/confirmation/rules-editor/shell/the-shell-gives-the-centre-the-drag-orderings.test.tsx`
- `src/components/confirmation/rules/the-rules-center-mounts-the-plan-and-the-winback-section.test.tsx`
- `src/lib/confirmation-center/rules-engine/gate.test.ts`
- `src/lib/confirmation-center/rules-engine/guard.test.ts`
- `src/lib/confirmation-center/rules-engine/oneoff.test.ts`
- `src/lib/confirmation-center/rules-engine/storage.test.ts`
- `src/lib/confirmation-center/rules-engine/templates.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-032](findings/rules.md#a-032) · [A-033](findings/rules.md#a-033) · [A-034](findings/rules.md#a-034) · [A-035](findings/rules.md#a-035) · [A-040](findings/rules.md#a-040). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-15: The rules editor saves only what it owns, and never over what it did not read

Closes A-032, A-033, A-034, A-035, A-040 of docs/audit/2026-12-oms-audit/01-findings.md (step F-15 of 02-fix-plan.md).

**What must work**
- «احفظ» in the editor never flips «نزول الاسترجاع» or any other switch, whoever flipped it and whenever.
- A holder of `confirmation.rules_edit` alone cannot move a win-back or editor switch through the document door.
- «ابدأ تجربة» / «الغي التجربة» followed by «احفظ» keeps the experiment's state.
- «حمّل القواعد الافتراضية» is refused while the draft is dirty.
- What she typed survives «بسيط ⇄ محترف», closing the drawer and turning the phone; leaving with a dirty draft asks.

**Tests** (each fails before the change and passes after it)
- the audit's proof `rules/a-document-save-must-not-move-the-winback-or-editor-switches.test.ts`, copied into src/ beside the code it tests
- the audit's proof `rules/an-experiment-started-beside-the-draft-outlives-the-next-save.test.ts`, copied into src/ beside the code it tests
- the audit's proof `rules/the-ready-rules-do-not-throw-away-what-she-has-not-saved.test.tsx`, copied into src/ beside the code it tests
- the audit's proof `rules/what-she-typed-survives-the-mode-switch-the-drawer-and-a-turned-phone.test.tsx`, copied into src/ beside the code it tests
- The five proof files must pass.
- «a pending save keeps the switches»; with D-11: a hook test «a save with a stale savedAt is refused and the draft is kept» (it changes the pinned last-write-wins test `useEngineEditor.test.tsx:191`).
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- RESTORE and «جرّب على أمس» keep the switches.
- The drawer asks no door while it has never been opened.
- Phone layout (PH1): one region open, the others `hidden`.
- A store that has written nothing.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- open questions of 03-decisions-for-ahmad.md answered first: D-11
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-16"></a>
### F-16 — A batch number never comes from a row count

| | |
|---|---|
| Closes | [A-043](findings/shipping.md#a-043) (عالي) |
| Risk | low — numbering only |
| Migration | no |
| Money | no |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | nothing — it can start now |
| After | no earlier step |

**Findings closed**

- [A-043](findings/shipping.md#a-043) — عالي — After «احذف الدفعة», every «إنشاء شحنة» that needs a new batch answers 409

**The rule the system must follow**

A batch number never comes from a count of rows: the next number is the highest existing suffix of the year plus one, and a collision is retried.

**Code change**

- Both creators — `src/app/api/ops/shipments/route.ts:455-462` and `src/app/api/shipping-batches/route.ts:128-131`: next number = highest existing suffix of the year + 1; retry the transaction on `P2002` as the transfer door does for order numbers (`ops/tracking/transfer/route.ts:292-297`).

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`shipping/a-deleted-empty-batch-does-not-block-the-next-shipment.test.ts`](proofs/shipping/a-deleted-empty-batch-does-not-block-the-next-shipment.test.ts.md) — A-043

To write with the fix:

- The proof file must pass (after «احذف الدفعة», the next «إنشاء شحنة» gets a batch).
- «two presses for two couriers at once both get a batch».

**What could break**

- Nothing reads the number as a count; the transfer door's own numbering is unchanged.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/app/api/ops/a-stale-list-cannot-rebatch.test.ts`

107 existing test files import or read the 5 source files this step names; the closest:

- `src/app/api/ops/the-shipping-lists-offer-their-warehouses.test.ts`
- `src/app/api/ops/shipments/a-trolley-leaves-from-one-warehouse.test.ts`
- `src/app/api/ops/shipments/the-courier-asks-about-one-parcel.test.ts`
- `src/app/api/orders/money-and-customers-stay-with-their-keys.test.ts`
- `src/components/screens/the-dispatch-result-is-one-component-on-both-screens.test.tsx`
- `src/lib/orders-refuse-in-arabic.test.ts`
- `src/app/api/ops/shipments/the-list-reads-in-a-few-statements.test.ts`
- `src/app/api/shipping-batches/the-list-counts-what-the-press-would-move.test.ts`
- `src/app/api/shipping-batches/the-list-warns-before-the-press.test.ts`
- `src/components/screens/a-trolley-warns-before-the-press.test.tsx`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-043](findings/shipping.md#a-043). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-16: A batch number never comes from a row count

Closes A-043 of docs/audit/2026-12-oms-audit/01-findings.md (step F-16 of 02-fix-plan.md).

**What must work**
- After a batch was deleted, «إنشاء شحنة» creates the next batch instead of answering 409 for ever.

**Tests** (each fails before the change and passes after it)
- the audit's proof `shipping/a-deleted-empty-batch-does-not-block-the-next-shipment.test.ts`, copied into src/ beside the code it tests
- The proof file must pass (after «احذف الدفعة», the next «إنشاء شحنة» gets a batch).
- «two presses for two couriers at once both get a batch».
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- The first batch of a new year.
- Two shipments created in the same second.
- A deleted batch in the middle of the sequence (its number is not reused).

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-17"></a>
### F-17 — A parcel's courier, fee and label change together or not at all

| | |
|---|---|
| Closes | [A-045](findings/shipping.md#a-045) (عالي) · [A-046](findings/shipping.md#a-046) (عالي) · [A-047](findings/shipping.md#a-047) (عالي) · [A-012](findings/orders.md#a-012) (متوسط) |
| Risk | medium to high — a fee can be re-priced on the direct move (the owner's rule) |
| Migration | no |
| Money | YES (A-047: the fee of a parcel moved away from an agent — the owner's rule first; the other three write no new amount) |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | [D-12](03-decisions-for-ahmad.md#d-12) (for A-047 only) |
| After | no earlier step |

**Findings closed**

- [A-045](findings/shipping.md#a-045) — عالي — «إنشاء شحنة» writes a new courier, fee and COD and keeps the old waybill seal and the hand-typed barcode
- [A-046](findings/shipping.md#a-046) — عالي — The order window changes «شركة التوصيل» of a parcel that is on another courier's trolley, or already with him
- [A-047](findings/shipping.md#a-047) — عالي — «تحويل» away from a مندوب is one unconditional write that keeps his fee and his waybill
- [A-012](findings/orders.md#a-012) — متوسط — «بيانات التتبع» remembers a courier she picked and cancelled (or picked on the previous order) and assigns it on the next «حفظ»; «— بدون —» cannot be chosen

**The rule the system must follow**

Whoever changes a parcel's courier changes its fee, its COD and its label with it, or is refused; a parcel on a trolley or with a courier changes courier only through «تحويل».

**Code change**

- `POST /api/ops/shipments` (A-045): select `trackingNumber` and `totalAmount`, compare with what it is about to write, and when the courier or the COD differs clear the three label columns after releasing the old courier's parcel (`releaseCourierParcel`, `order-cancel.ts:633`) — or refuse with the attestation `moveBeforeHandover` already asks; return the list of orders to reprint.
- `PATCH /api/orders/[id]` `assign_provider` (A-046): refuse 409, pointing to «تحويل», when `shippingBatchId` is set or the parcel has left (`handedToCourier`); the form hides the select in those states.
- The DIRECT move away from an agent (A-047): go through the same helper rules as `moveBeforeHandover` — fee compared or re-priced by the owner's rule (D-12), label cleared, version in the condition, target trolley locked.
- `ShippingSection.tsx` «بيانات التتبع» (A-012): `setProviderId('')` in the opening handler and on «إلغاء» / `onClose`; key the section by `order.id`; drop the «— بدون —» option or send an explicit clear.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`shipping/a-held-parcel-rebatched-does-not-keep-a-waybill-that-says-something-else.test.ts`](proofs/shipping/a-held-parcel-rebatched-does-not-keep-a-waybill-that-says-something-else.test.ts.md) — A-045
- [`shipping/the-order-window-does-not-rename-the-courier-of-a-parcel-that-is-already-his.test.ts`](proofs/shipping/the-order-window-does-not-rename-the-courier-of-a-parcel-that-is-already-his.test.ts.md) — A-046
- [`shipping/a-transfer-from-an-agent-does-not-keep-his-fee-and-his-waybill.test.ts`](proofs/shipping/a-transfer-from-an-agent-does-not-keep-his-fee-and-his-waybill.test.ts.md) — A-047

To write with the fix:

- The three shipping proof files must pass.
- «cancel then reopen shows the stored courier»; «the arrows do not carry the pick».
- The negative at `src/app/api/ops/a-stale-list-cannot-rebatch.test.ts:275-295` is rewritten with the fix (it expects 200 on «جاهز للاستلام») — the PR says so.

**What could break**

- People who fix a wrong courier from the order window after batching must use «تحويل».
- The reprint list is new information the batch screen must show.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/app/api/ops/a-stale-list-cannot-rebatch.test.ts`
- `src/lib/couriers/scope.test.ts`

276 existing test files import or read the 15 source files this step names; the closest:

- `src/lib/the-settlement-invariants.test.ts`
- `src/lib/every-money-writer-is-known.test.ts`
- `src/lib/the-frontend-invariants.test.ts`
- `src/lib/the-parcel-says-what-is-in-it-and-where-it-goes.test.ts`
- `src/app/api/ops/shipments/a-trolley-leaves-from-one-warehouse.test.ts`
- `src/app/api/orders/each-order-action-asks-its-own-key.test.ts`
- `src/components/orders/a-refused-call-or-lock-is-said.test.tsx`
- `src/components/orders/the-arrows-are-not-drawn-greyed.test.tsx`
- `src/components/orders/the-cost-panel-follows-the-finance-key.test.tsx`
- `src/components/orders/the-order-sheet-reads-in-phone-order.test.tsx`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-045](findings/shipping.md#a-045) · [A-046](findings/shipping.md#a-046) · [A-047](findings/shipping.md#a-047) · [A-012](findings/orders.md#a-012). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-17: A parcel's courier, fee and label change together or not at all

Closes A-045, A-046, A-047, A-012 of docs/audit/2026-12-oms-audit/01-findings.md (step F-17 of 02-fix-plan.md).

**What must work**
- A held parcel batched again with another courier does not keep the old waybill seal or the hand-typed barcode.
- The order window cannot rename the courier of a parcel that is on a trolley or already with a courier.
- A parcel moved away from an agent does not keep his fee and his waybill (per D-12).
- «بيانات التتبع» shows the stored courier every time it opens; a pick she cancelled is not assigned by the next «حفظ».

**Tests** (each fails before the change and passes after it)
- the audit's proof `shipping/a-held-parcel-rebatched-does-not-keep-a-waybill-that-says-something-else.test.ts`, copied into src/ beside the code it tests
- the audit's proof `shipping/the-order-window-does-not-rename-the-courier-of-a-parcel-that-is-already-his.test.ts`, copied into src/ beside the code it tests
- the audit's proof `shipping/a-transfer-from-an-agent-does-not-keep-his-fee-and-his-waybill.test.ts`, copied into src/ beside the code it tests
- The three shipping proof files must pass.
- «cancel then reopen shows the stored courier»; «the arrows do not carry the pick».
- The negative at `src/app/api/ops/a-stale-list-cannot-rebatch.test.ts:275-295` is rewritten with the fix (it expects 200 on «جاهز للاستلام») — the PR says so.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- A parcel alive at an API courier must be cancelled there first (the helper exists).
- A fee typed by hand before batching.
- An order with no courier yet.
- The arrows between two orders with the section open.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- a money figure is on this step's path: the owner's written yes is quoted in the PR, and the PR shows the figure before and after on one example
- open questions of 03-decisions-for-ahmad.md answered first: D-12
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-18"></a>
### F-18 — A replacement raised by a transfer is on a trolley only when it is ready

| | |
|---|---|
| Closes | [A-044](findings/shipping.md#a-044) (عالي) |
| Risk | medium to high — road 2 writes a fee |
| Migration | no (rows already in this state need one read, not a migration) |
| Money | YES on road 2 (a fee is written) |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | [D-13](03-decisions-for-ahmad.md#d-13) |
| After | no earlier step |

**Findings closed**

- [A-044](findings/shipping.md#a-044) — عالي — «تحويل» after handover: the replacement lands on the new company's trolley «جاهز للشحن», unpriced, and the handover leaves it without a word

**The rule the system must follow**

A parcel on a trolley is «جاهز للاستلام», priced and pending collection; anything else is not on a trolley; and the handover names whatever it leaves behind.

**Code change**

- `src/app/api/ops/tracking/transfer/route.ts`: one of two roads (D-13) — (1) the transfer raises the replacement with no trolley, so «إنشاء شحنة» prices and batches it; or (2) it joins as every joiner does (status, `resolveDeliveryFee` / `codForOrder`, `PENDING_COLLECTION`, after `assertReadyToShip`).
- Either way: the handover (`src/app/api/shipping-batches/[id]/route.ts`) refuses and names a member that is neither «جاهز للاستلام» nor already with the courier; `shipmentListWhere` (`batching-guard.ts`) adds `shippingBatchId: null` to its waiting branch.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`shipping/a-replacement-raised-by-a-transfer-is-not-put-on-a-trolley-unready.test.ts`](proofs/shipping/a-replacement-raised-by-a-transfer-is-not-put-on-a-trolley-unready.test.ts.md) — A-044
- [`shipping/the-handover-does-not-leave-a-trolley-member-behind-without-a-word.test.ts`](proofs/shipping/the-handover-does-not-leave-a-trolley-member-behind-without-a-word.test.ts.md) — A-044

To write with the fix:

- The two proof files must pass.
- A read that lists the rows already in this state on a copy of the data (run by the owner; a number, no write).

**What could break**

- Road 2 changes what a transfer costs (a fee is written at the transfer).
- The handover gains a refusal: a trolley with an unready member cannot be closed until it is dealt with.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/app/api/ops/a-stale-list-cannot-rebatch.test.ts`

128 existing test files import or read the 11 source files this step names; the closest:

- `src/lib/the-settlement-invariants.test.ts`
- `src/lib/replacement-order.test.ts`
- `src/lib/the-parcel-says-what-is-in-it-and-where-it-goes.test.ts`
- `src/app/api/ops/shipments/a-trolley-leaves-from-one-warehouse.test.ts`
- `src/app/api/ops/shipments/export/the-file-of-the-ready-tab-leaves-the-postponed-out.test.ts`
- `src/lib/parcel-swap.test.ts`
- `src/app/api/ops/shipments/the-courier-asks-about-one-parcel.test.ts`
- `src/lib/a-held-packed-parcel-is-batchable-again.test.ts`
- `src/lib/every-money-writer-is-known.test.ts`
- `src/app/api/ops/a-batch-ends-the-hold.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-044](findings/shipping.md#a-044). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-18: A replacement raised by a transfer is on a trolley only when it is ready

Closes A-044 of docs/audit/2026-12-oms-audit/01-findings.md (step F-18 of 02-fix-plan.md).

**What must work**
- After «تحويل» of a handed-over parcel, the replacement is either off the trolley until «إنشاء شحنة», or on it fully priced — never on it «جاهز للشحن» and unpriced.
- «إغلاق الشحنة» does not leave a trolley member behind without a word.

**Tests** (each fails before the change and passes after it)
- the audit's proof `shipping/a-replacement-raised-by-a-transfer-is-not-put-on-a-trolley-unready.test.ts`, copied into src/ beside the code it tests
- the audit's proof `shipping/the-handover-does-not-leave-a-trolley-member-behind-without-a-word.test.ts`, copied into src/ beside the code it tests
- The two proof files must pass.
- A read that lists the rows already in this state on a copy of the data (run by the owner; a number, no write).
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- A transfer to a courier that has no open trolley.
- A replacement whose stock is not ready (`assertReadyToShip`).
- Rows already in the broken state on live: listed, then fixed by hand or by a one-off the owner approves — run by the owner or on his written word, never by the implementer on his own.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- a money figure is on this step's path: the owner's written yes is quoted in the PR, and the PR shows the figure before and after on one example
- open questions of 03-decisions-for-ahmad.md answered first: D-13
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-19"></a>
### F-19 — Handover and returns act on what she counted

| | |
|---|---|
| Closes | [A-048](findings/shipping.md#a-048) (عالي) · [A-050](findings/shipping.md#a-050) (متوسط) · [A-051](findings/shipping.md#a-051) (متوسط) · [A-052](findings/shipping.md#a-052) (متوسط) · [A-053](findings/shipping.md#a-053) (منخفض) · [A-054](findings/shipping.md#a-054) (منخفض) |
| Risk | low to medium — guards on stock-moving doors |
| Migration | no |
| Money | no |
| Stock | protects (guards on what is received back into stock) |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | [D-14](03-decisions-for-ahmad.md#d-14) (A-050) · [D-15](03-decisions-for-ahmad.md#d-15) (A-051) |
| After | no earlier step |

**Findings closed**

- [A-048](findings/shipping.md#a-048) — عالي — «إغلاق الشحنة — سُلّمت للشركة» stamps what is on the trolley at the press, not what she counted
- [A-050](findings/shipping.md#a-050) — متوسط — The returns desk's door receives any order of the store, in any state
- [A-051](findings/shipping.md#a-051) — متوسط — «استلام الكل» receives what entered the list after she counted
- [A-052](findings/shipping.md#a-052) — متوسط — The single «استلم» / «رفض / ملغى» door takes no row lock
- [A-053](findings/shipping.md#a-053) — منخفض — The batch PATCH still rewrites the batch's courier, and answers every unnamed error «حدث خطأ داخلي»
- [A-054](findings/shipping.md#a-054) — منخفض — «أقرّ بالتنبيه وأتابع» stays ticked when the list reloads with another warning

**The rule the system must follow**

A press that closes or receives carries what she saw: the count of the trolley, the moment of the list, the warning she acknowledged; and a door that moves stock locks the row it moves.

**Code change**

- Handover (A-048): the body carries `expectedCount` (or the ids); the server compares inside the transaction and answers 409 with the numbers; the answer returns the count; the desk asks the phone's question with the count.
- `receiveReturn` (A-050): ask the pending list's own states before it writes; 409 `NOT_A_RETURN` otherwise (the exact states per D-14).
- «استلام الكل» (A-051): the body carries the moment of the count (or the total); the server walks only what was pending before it and reports the rest (per D-15).
- The single «استلم» / «رفض / ملغى» door (A-052): the row lock the bulk door already takes (RV1732).
- The batch PATCH (A-053): drop `deliveryProviderId` from it (the transfer door is the way), use `apiErrorResponse`, fix the word.
- «أقرّ بالتنبيه وأتابع» (A-054): clear `acknowledged` where the selection is cleared, or send the block codes that were acknowledged.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`shipping/a-return-is-received-only-for-a-parcel-that-left.test.ts`](proofs/shipping/a-return-is-received-only-for-a-parcel-that-left.test.ts.md) — A-050
- [`shipping/the-single-deliver-door-records-one-parcel-once.test.ts`](proofs/shipping/the-single-deliver-door-records-one-parcel-once.test.ts.md) — A-052

Scripts and outputs of the audit to run again on the branch (local copy only):

- [`verify/verify4-batch-door.test.ts`](proofs/verify/verify4-batch-door.test.ts.md) — A-048 · A-053
- [`verify/verify4-receive-all.test.ts`](proofs/verify/verify4-receive-all.test.ts.md) — A-051

To write with the fix:

- The two proof files must pass (a return only for a parcel that left; the single door records one parcel once).
- «a handover with a stale count is refused and writes nothing»; «a parcel that enters after the moment is not received».
- The four characterisation tests of `proofs/verify/` have their expectations turned round.

**What could break**

- The returns desk refuses states it accepts today (D-14 decides which).
- Scripts or the phone app that close a batch without the count: an absent `expectedCount` must keep today's behaviour until they send it.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/app/api/ops/a-stale-list-cannot-rebatch.test.ts`

154 existing test files import or read the 13 source files this step names; the closest:

- `src/lib/the-inventory-invariants.test.ts`
- `src/lib/parcel-tracking/deliver-many.test.ts`
- `src/lib/every-delivery-door-records-a-short-shelf.test.ts`
- `src/lib/a-delivery-leaves-from-its-warehouse.test.ts`
- `src/lib/delivery-undo.test.ts`
- `src/lib/legacy-take-back.test.ts`
- `src/lib/stock-consumption.test.ts`
- `src/lib/the-settlement-invariants.test.ts`
- `src/lib/money-written-once.test.ts`
- `src/lib/parcel-tracking/pickup-box.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-048](findings/shipping.md#a-048) · [A-050](findings/shipping.md#a-050) · [A-051](findings/shipping.md#a-051) · [A-052](findings/shipping.md#a-052) · [A-053](findings/shipping.md#a-053) · [A-054](findings/shipping.md#a-054). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-19: Handover and returns act on what she counted

Closes A-048, A-050, A-051, A-052, A-053, A-054 of docs/audit/2026-12-oms-audit/01-findings.md (step F-19 of 02-fix-plan.md).

**What must work**
- «إغلاق الشحنة — سُلّمت للشركة» closes the number of parcels she saw, or refuses with both numbers.
- The returns desk receives only a parcel that left and came back.
- «استلام الكل» receives what was pending when she counted; what entered later is reported, not received.
- Two presses of «استلم» on one parcel record one receipt.
- The batch PATCH no longer rewrites the courier; its errors are named.

**Tests** (each fails before the change and passes after it)
- the audit's proof `shipping/a-return-is-received-only-for-a-parcel-that-left.test.ts`, copied into src/ beside the code it tests
- the audit's proof `shipping/the-single-deliver-door-records-one-parcel-once.test.ts`, copied into src/ beside the code it tests
- The two proof files must pass (a return only for a parcel that left; the single door records one parcel once).
- «a handover with a stale count is refused and writes nothing»; «a parcel that enters after the moment is not received».
- The four characterisation tests of `proofs/verify/` have their expectations turned round.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- A parcel added to the trolley between her count and her press.
- A parcel «تم التسليم» not yet settled at the returns desk (D-14).
- «استلام الكل» is behind the owner-only key `ops.returns_receive_all`.
- The warning changes while the box is ticked.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- open questions of 03-decisions-for-ahmad.md answered first: D-14, D-15
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-20"></a>
### F-20 — A delivery or a return recorded at the desks is announced

| | |
|---|---|
| Closes | [A-049](findings/shipping.md#a-049) (عالي) |
| Risk | medium — more events leave the system (apps, the ad platform) |
| Migration | no |
| Money | no |
| Stock | no |
| Customer data | no (the event's fields are the contract's, unchanged) |
| Order creation | no |
| Published contract | no change of shape (events the contract already defines are sent from two more places) |
| Owner first | [D-16](03-decisions-for-ahmad.md#d-16) (the backlog holds this as RV1738 «needs owner») |
| After | no earlier step |

**Findings closed**

- [A-049](findings/shipping.md#a-049) — عالي — A delivery or a return recorded at the ops desks tells no installed app and queues no conversion

**The rule the system must follow**

A delivery is a delivery whichever desk records it: the installed apps hear `order.delivered` and the conversion is queued, and a return is told the same way.

**Code change**

- As RV1738: the ops desks' delivery and return writers call the same announcer the courier path calls (`src/lib/apps/events.ts` emitters and the conversions queue); the envelope, the headers and the six event names do not change.

**Tests that must fail before and pass after**

To write with the fix:

- «a delivery recorded at the desk queues one `order.delivered` and one conversion»; the returned twin.
- The contract tests stay green untouched.

**What could break**

- System 7 and the ad platform start receiving events for desk deliveries they did not get before — volumes rise; the owner rules first (D-16).

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/lib/apps/events.test.ts`
- `src/lib/apps/events-sites.test.ts`

162 existing test files import or read the 9 source files this step names; the closest:

- `src/lib/the-settlement-invariants.test.ts`
- `src/lib/parcel-tracking/deliver-many.test.ts`
- `src/lib/delivery-undo.test.ts`
- `src/lib/a-return-counts-every-piece.test.ts`
- `src/lib/every-delivery-door-records-a-short-shelf.test.ts`
- `src/lib/a-delivery-leaves-from-its-warehouse.test.ts`
- `src/lib/legacy-take-back.test.ts`
- `src/lib/parcel-swap-events.test.ts`
- `src/lib/parcel-swap.test.ts`
- `src/lib/partial-from-matching.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-049](findings/shipping.md#a-049). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-20: A delivery or a return recorded at the desks is announced

Closes A-049 of docs/audit/2026-12-oms-audit/01-findings.md (step F-20 of 02-fix-plan.md).

**What must work**
- A delivery recorded at «التسليمات» tells the installed apps and queues its conversion, once.
- A return recorded at the returns desk is told the same way.

**Tests** (each fails before the change and passes after it)
- «a delivery recorded at the desk queues one `order.delivered` and one conversion»; the returned twin.
- The contract tests stay green untouched.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- A delivery recorded twice (the row lock of F-19).
- «تراجع عن التسليم» after the event went out.
- A store with no app installed: nothing is queued.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- open questions of 03-decisions-for-ahmad.md answered first: D-16
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-21"></a>
### F-21 — Stock writes carry what the screen saw

| | |
|---|---|
| Closes | [A-056](findings/inventory.md#a-056) (عالي) · [A-057](findings/inventory.md#a-057) (عالي) · [A-058](findings/inventory.md#a-058) (عالي) · [A-064](findings/inventory.md#a-064) (منخفض) |
| Risk | medium — the variants golden file pins today's write shape |
| Migration | no |
| Money | no (cost figures are read, not changed) |
| Stock | YES (counts are written as differences, under a lock) |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | nothing — it can start now |
| After | no earlier step |

**Findings closed**

- [A-056](findings/inventory.md#a-056) — عالي — «حفظ المقاسات والألوان» writes every combination's count as the screen loaded it: any save (a price, a SKU, a name) puts back the pieces delivered meanwhile, or wipes what came back
- [A-057](findings/inventory.md#a-057) — عالي — The count sheet: «احفظ العدّ» and «سلّم الجرد» send every box as it was loaded when the sheet opened, and overwrite what another keeper counted since
- [A-058](findings/inventory.md#a-058) — عالي — «جرد مخزون» (a store not distributed over warehouses): the screen shows «المتاح في النظام» and «الفرق الذي سيُسجَّل» from a list loaded when the page opened, and the door applies another difference to a newer figure
- [A-064](findings/inventory.md#a-064) — منخفض — A store not distributed over warehouses: a delivery reads a size's count and writes it back as an absolute number with no lock — a return or a «المقاسات والألوان» save that lands between the two statements is lost

**The rule the system must follow**

A count is written only when the person on that screen changed it, as a difference from what she saw, under a lock — never as an absolute number read earlier.

**Code change**

- Variants (A-056): `ProductVariants.tsx` sends `onHandWas` (what it loaded) beside `onHand` per row; `variants/route.ts` (the non-distributed path, `:225-251`), under `lockVariants`: if `onHand === onHandWas` do not write `onHand` at all; if it changed and the server's row ≠ `onHandWas` → 409 with a sentence naming the size and both numbers. (Simpler alternative: the screen does not send `onHand` for untouched rows and the door ignores the absent.) The golden file `variants.main-golden.json` is regenerated.
- Count sheet (A-057): `StockCountsScreen.tsx › SheetDialog` keeps an «as loaded» copy beside `typed`; `answers()` sends a line only when it differs; `answersSchema` accepts an optional `seenCountedAt` (`null` = seen uncounted, AU-F21-2) per line and `recordAnswers` refuses `LINE_RECOUNTED` (409) when the line's `countedAt` is newer.
- «جرد مخزون» (A-058): `InventoryBalancesScreen.tsx` reloads `/api/inventory` when the dialog opens, sends `shownAvailable: systemQty` and shows `data.difference` / `data.message` before closing; `api/inventory/route.ts` (the non-distributed `recount` branch) moves the read of `onHandTotal` / `reservedElsewhere` inside `db.$transaction` after `lockProductsStock(tx, companyId, [productId])`, and answers 409 `COUNT_BASIS_MOVED` with both numbers when `shownAvailable` no longer holds.
- `drawDownVariants` (A-064, the non-distributed path): `SELECT … FOR UPDATE` ordered by id, then read and write — or a conditional `updateMany` with `decrement`.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`inventory/saving-a-sku-does-not-put-back-the-pieces-a-delivery-took.test.ts`](proofs/inventory/saving-a-sku-does-not-put-back-the-pieces-a-delivery-took.test.ts.md) — A-056
- [`inventory/saving-my-count-does-not-send-back-a-line-somebody-else-recounted.test.tsx`](proofs/inventory/saving-my-count-does-not-send-back-a-line-somebody-else-recounted.test.tsx.md) — A-057

To write with the fix:

- The two proof files must pass (a SKU save does not put back the pieces a delivery took; my count does not send back a line somebody else recounted).
- «a count changed against an old number is refused 409»; «a count written against 40 when the available became 38 is refused and writes no batch»; a source test «the read and the write are in one transaction under the stock lock»; a real-database test with two overlapping transactions for `drawDownVariants`.

**What could break**

- The golden file pins the present write for a non-distributed store: it changes by decision, in the same PR.
- A keeper who types over a number that moved is refused and must reload.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/app/api/products/the-list-and-the-page-say-the-fixed-cost.test.ts`

83 existing test files import or read the 8 source files this step names; the closest:

- `src/lib/the-inventory-invariants.test.ts`
- `src/lib/warehouses.test.ts`
- `src/lib/a-short-shelf-is-not-a-crash.test.ts`
- `src/lib/every-delivery-door-records-a-short-shelf.test.ts`
- `src/lib/stock-consumption.test.ts`
- `src/app/api/products/[id]/variants/an-unplaced-store-counts-its-variants-as-before.test.ts` — its golden file is the one this step regenerates (see «What could break»)
- `src/components/screens/the-stock-counts-screen-stays-blind.test.tsx`
- `src/lib/a-delivery-leaves-from-its-warehouse.test.ts`
- `src/lib/money-written-once.test.ts`
- `src/app/api/ops/returns-and-the-count-name-a-warehouse.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-056](findings/inventory.md#a-056) · [A-057](findings/inventory.md#a-057) · [A-058](findings/inventory.md#a-058) · [A-064](findings/inventory.md#a-064). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-21: Stock writes carry what the screen saw

Closes A-056, A-057, A-058, A-064 of docs/audit/2026-12-oms-audit/01-findings.md (step F-21 of 02-fix-plan.md).

**What must work**
- Saving a price, a SKU or a name on «المقاسات والألوان» never changes a count she did not touch.
- «احفظ العدّ» / «سلّم الجرد» write only the lines she changed and never over a newer count.
- «جرد مخزون» compares with the number it showed, or refuses with both numbers.
- A delivery and a return on the same size at the same moment both count.

**Tests** (each fails before the change and passes after it)
- the audit's proof `inventory/saving-a-sku-does-not-put-back-the-pieces-a-delivery-took.test.ts`, copied into src/ beside the code it tests
- the audit's proof `inventory/saving-my-count-does-not-send-back-a-line-somebody-else-recounted.test.tsx`, copied into src/ beside the code it tests
- The two proof files must pass (a SKU save does not put back the pieces a delivery took; my count does not send back a line somebody else recounted).
- «a count changed against an old number is refused 409»; «a count written against 40 when the available became 38 is refused and writes no batch»; a source test «the read and the write are in one transaction under the stock lock»; a real-database test with two overlapping transactions for `drawDownVariants`.
- every existing test stays green without being edited, except the golden file `variants.main-golden.json` read by `src/app/api/products/[id]/variants/an-unplaced-store-counts-its-variants-as-before.test.ts` — it pins today's write shape and is regenerated in this PR, by decision; the fake client inside that test is taught what the new write uses where it needs it (today it knows `increment` only and answers every `$queryRaw` with an empty list — `:85`, `:99`), and none of its assertions changes

**Edge cases**
- A store not distributed over warehouses (the path all four findings live on) and a distributed one (must stay as it is).
- A count typed equal to the loaded one.
- The id order of the row locks avoids a deadlock (RV2597).
- Approving and freezing a count sheet are not touched.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-22"></a>
### F-22 — A product that entered the books is not deleted

| | |
|---|---|
| Closes | [A-055](findings/inventory.md#a-055) (عالي) |
| Risk | low — a rare door that only narrows |
| Migration | no (turning `production_batches` / `inventory_movements` / `order_add_ons` into RESTRICT later would be one, by its own decision) |
| Money | protects |
| Stock | protects |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | [D-17](03-decisions-for-ahmad.md#d-17) |
| After | no earlier step |

**Findings closed**

- [A-055](findings/inventory.md#a-055) — عالي — «حذف المنتج» deletes the image files before it refuses, and deletes a product that holds stock or was sold as an add-on (its batches, its ledger and the add-on lines go with it by CASCADE)

**The rule the system must follow**

A product that entered the books is switched off, not deleted; and nothing is destroyed before the refusal is known.

**Code change**

- `DELETE` in `src/app/api/products/[id]/route.ts`: replace `orders: { take: 1 }` by one count inside a transaction over `orderItem` · `orderAddOn` · `productionBatch` · `inventoryMovement` · `stockTransferLine` (`productId` and `toProductId`) · `stockExitLine` · `stockCountLine` · `telegramUpsellProduct`; any count above zero → 409 with a sentence naming the reason.
- Move the `deleteStoredFile` loop to after `db.product.delete` succeeded; catch `P2003` with an Arabic sentence (RV1910).

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`inventory/deleting-a-product-is-refused-before-anything-is-lost.test.ts`](proofs/inventory/deleting-a-product-is-refused-before-anything-is-lost.test.ts.md) — A-055

To write with the fix:

- The proof file's three cases must pass (A · B1 · B2).
- «a product with no trace is deleted, and its images after it».

**What could break**

- Owners who delete test products with stock must set them «غير نشط» instead (D-17).

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/app/api/a-store-reads-its-own.test.ts`

23 existing test files import or read the 2 source files this step names; the closest:

- `src/components/screens/the-products-list-says-its-numbers.test.tsx`
- `src/components/screens/the-products-list-wears-the-kit.test.tsx`
- `src/components/screens/price-box-can-be-empty.test.tsx`
- `src/components/screens/the-busiest-screens-keep-the-main-action-and-fold-the-rest.test.tsx`
- `src/components/screens/the-products-screen-sorts-the-unfiled.test.tsx`
- `src/app/api/products/base-price-door.test.ts`
- `src/app/api/products/one-rule-one-count.test.ts`
- `src/app/api/products/the-list-and-the-page-say-the-fixed-cost.test.ts`
- `src/lib/an-empty-list-offers-the-first-step.test.tsx`
- `src/lib/categories.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-055](findings/inventory.md#a-055). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-22: A product that entered the books is not deleted

Closes A-055 of docs/audit/2026-12-oms-audit/01-findings.md (step F-22 of 02-fix-plan.md).

**What must work**
- «حذف المنتج» on a product that holds stock, or was sold as an add-on, is refused with a sentence and nothing is lost — not its images, batches or ledger.
- A product with no trace at all is still deleted.

**Tests** (each fails before the change and passes after it)
- the audit's proof `inventory/deleting-a-product-is-refused-before-anything-is-lost.test.ts`, copied into src/ beside the code it tests
- The proof file's three cases must pass (A · B1 · B2).
- «a product with no trace is deleted, and its images after it».
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- A product that is only an add-on of old orders.
- A product that was a transfer's target.
- A storage failure while deleting the images after the row is gone (logged, not fatal).

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- open questions of 03-decisions-for-ahmad.md answered first: D-17
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-23"></a>
### F-23 — The offers form writes only what it shows

| | |
|---|---|
| Closes | [A-059](findings/inventory.md#a-059) (عالي) · [A-060](findings/inventory.md#a-060) (عالي) |
| Risk | low |
| Migration | no |
| Money | protects (an offer's price and state; nothing is computed differently) |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | nothing — it can start now |
| After | no earlier step |

**Findings closed**

- [A-059](findings/inventory.md#a-059) — عالي — «عروض المنتج»: the «تعديل» form holds a whole copy of the offer while the row's buttons stay live — «حفظ العرض» puts a paused offer back on sale and undoes «الافتراضي» and the order of the rows
- [A-060](findings/inventory.md#a-060) — عالي — The «ينتهي العرض» box is never sent: the seller sets an end date and the offer keeps selling after it

**The rule the system must follow**

A form writes only what it shows and what she changed: an offer's state and order have their own buttons, and a box on the form is sent.

**Code change**

- `ProductOffers.tsx › save()`: for an existing offer (`draft.id`) send only the fields that differ from the current row in `offers` (or drop `status` / `sortOrder` from the body, and `isDefault` unless the box changed); disable the rows' buttons while a draft is open (`disabled={busy || !!draft}`) or close the form with a question when one is pressed.
- Add `endsAt: draft.endsAt` to the body (RV219).

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`inventory/an-offer-i-stopped-stays-stopped-when-i-save-its-open-edit.test.tsx`](proofs/inventory/an-offer-i-stopped-stays-stopped-when-i-save-its-open-edit.test.tsx.md) — A-059

To write with the fix:

- The proof file must pass (an offer I stopped stays stopped when I save its open edit).
- «the end date typed in the form is sent»; the existing door test proves that what is not sent is not written (`src/app/api/offers/[id]/route.test.ts:109`).

**What could break**

- Offers whose end date was typed and never saved will start ending once their owners re-save them — nothing changes by itself.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/app/api/offers/[id]/route.test.ts`
- `src/lib/an-offer-price-has-one-door.test.ts`

69 existing test files import or read the 3 source files this step names; the closest:

- `src/components/products/the-offer-boxes-and-their-doors-agree.test.tsx`
- `src/lib/the-offer-after-the-order.test.ts`
- `src/lib/v1/a-hidden-offer-is-named-never-matched.test.ts`
- `src/components/products/the-offers-can-be-dragged.test.tsx`
- `src/lib/v1/a-bot-amend-keeps-the-rescue-offer.test.ts`
- `src/lib/v1/a-landing-key-sees-one-country.test.ts`
- `src/lib/v1/a-landing-key-sees-one-store.test.ts`
- `src/lib/v1/a-landing-order-carries-its-ad.test.ts`
- `src/lib/v1/a-landing-order-picks-each-piece.test.ts`
- `src/lib/v1/a-pages-order-names-its-sender.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-059](findings/inventory.md#a-059) · [A-060](findings/inventory.md#a-060). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-23: The offers form writes only what it shows

Closes A-059, A-060 of docs/audit/2026-12-oms-audit/01-findings.md (step F-23 of 02-fix-plan.md).

**What must work**
- «حفظ العرض» never puts a paused offer back on sale.
- An end date typed in «ينتهي العرض» is saved, and the offer stops selling after it.

**Tests** (each fails before the change and passes after it)
- the audit's proof `inventory/an-offer-i-stopped-stays-stopped-when-i-save-its-open-edit.test.tsx`, copied into src/ beside the code it tests
- The proof file must pass (an offer I stopped stays stopped when I save its open edit).
- «the end date typed in the form is sent»; the existing door test proves that what is not sent is not written (`src/app/api/offers/[id]/route.test.ts:109`).
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- A new offer (no `draft.id`) sends everything.
- The default box changed and nothing else.
- An offer whose end date is cleared.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-24"></a>
### F-24 — A file statement is re-judged when its rows are carried out

| | |
|---|---|
| Closes | [A-069](findings/finance.md#a-069) (عالي) |
| Risk | medium to high — settlement; an approval that used to pass can now stop |
| Migration | no |
| Money | YES (what settles and what is proposed as a deduction; the arithmetic of a row is the existing one, re-run) |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | nothing — it can start now |
| After | no earlier step |

**Findings closed**

- [A-069](findings/finance.md#a-069) — عالي — A row of a FILE statement keeps the figures of the moment «طابق» was pressed: the close asks «من يتحمّل الفرق؟» for a difference that no longer exists, and a clean row settles a parcel that came back

**The rule the system must follow**

A file statement is re-judged at the moment its rows are carried out, exactly like a manual one: a row never settles on the figures of the moment «طابق» was pressed.

**Code change**

- Run `runMatching` for every statement inside the approval and the close (`src/app/api/finance/statements/[id]/route.ts:346`, `close/route.ts:116` — drop the `isManualHash` condition; kept answers survive by design).
- For rows that keep an answer, re-measure the shortfall from the order's current `expectedAmountFor` in `statement-close.ts:382-397`.
- Add the shipping-state look to `stillSettlableWhere` (not RETURNED / RETURN_REQUESTED / CANCELLED), as `stillAcceptableWhere` has.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`finance/a-row-matched-before-the-order-changed.test.ts`](proofs/finance/a-row-matched-before-the-order-changed.test.ts.md) — A-069

To write with the fix:

- The proof file must pass.
- Route test «a partial recorded on the follow-up screen after «طابق» closes with no shortfall question».

**What could break**

- An approval that used to pass now stops when a row turned into a question (RV812 describes the same trade for manual statements).
- Large statements near the transaction budget.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/lib/the-settlement-invariants.test.ts`
- `src/app/api/finance/statements/a-decision-is-carried-out-by-the-approval.test.ts`
- `src/app/api/finance/statements/the-same-statement-ends-the-same-either-way.test.ts`
- `src/app/api/finance/statements/a-shortfall-is-proposed-at-the-approval.test.ts`

87 existing test files import or read the 7 source files this step names; the closest:

- `src/lib/an-exchange-is-the-couriers-figure-with-a-reason.test.ts`
- `src/lib/a-closed-statement-is-corrected-by-a-settlement-statement.test.ts`
- `src/app/api/finance/statements/the-clean-lines-settle-at-the-approval.test.ts`
- `src/app/api/finance/statements/the-early-step-has-a-clock.test.ts`
- `src/lib/return-undo.test.ts`
- `src/app/api/finance/statements/the-money-is-posted-and-the-orders-wait-for-the-close.test.ts`
- `src/app/api/finance/statements/an-exchange-is-settled-at-their-figure-and-charges-nobody.test.ts`
- `src/app/api/finance/statements/a-partial-word-needs-the-door-first.test.ts`
- `src/app/api/finance/statements/the-handover-is-a-statement.test.ts`
- `src/lib/parcel-swap.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-069](findings/finance.md#a-069). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-24: A file statement is re-judged when its rows are carried out

Closes A-069 of docs/audit/2026-12-oms-audit/01-findings.md (step F-24 of 02-fix-plan.md).

**What must work**
- A row matched before its order changed (a partial delivery, a return, a cancel) is judged again at the approval and at the close.
- The close does not ask «من يتحمّل الفرق؟» for a difference that no longer exists, and does not settle a parcel that came back.

**Tests** (each fails before the change and passes after it)
- the audit's proof `finance/a-row-matched-before-the-order-changed.test.ts`, copied into src/ beside the code it tests
- The proof file must pass.
- Route test «a partial recorded on the follow-up screen after «طابق» closes with no shortfall question».
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- Kept answers on rows that did not change survive.
- A statement of several hundred rows inside the 30-second transaction budget (RV1850).
- A manual statement: unchanged.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- a money figure is on this step's path: the owner's written yes is quoted in the PR, and the PR shows the figure before and after on one example
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-25"></a>
### F-25 — The commission screens say what is owed

| | |
|---|---|
| Closes | [A-070](findings/finance.md#a-070) (عالي) · [A-071](findings/finance.md#a-071) (عالي) · [A-072](findings/finance.md#a-072) (عالي) · [A-080](findings/finance.md#a-080) (منخفض) · [A-083](findings/finance.md#a-083) (منخفض) |
| Risk | low — display and reads; the pay door is unchanged |
| Migration | no |
| Money | a displayed figure only (the totals shown change where they were cut or mixed; `payCommission` is not touched) |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | [D-18](03-decisions-for-ahmad.md#d-18) (A-072) |
| After | no earlier step |

**Findings closed**

- [A-070](findings/finance.md#a-070) — عالي — «صرف» exists only on the table of the CURRENT month: commission that became payable after its month ended cannot be paid until the same person has a payable in the new month
- [A-071](findings/finance.md#a-071) — عالي — «عمولات الشهر الحالي» adds up only the newest 1000 entries of the whole company
- [A-072](findings/finance.md#a-072) — عالي — The commission table adds JOD and USD (and every store) into one number and prints it with the viewer's country currency
- [A-080](findings/finance.md#a-080) — منخفض — The commission screen swallows a failed totals read and draws «—» with no word of why; the reads it depends on load every order of the store that is not refused or cancelled
- [A-083](findings/finance.md#a-083) — منخفض — Two pages open on a key their own read does not accept

**The rule the system must follow**

The pay button follows what is owed, not the calendar; a total is never computed from a page; currencies are never added; an error is never an empty state; a page's first read accepts one of the page's keys.

**Code change**

- `CommissionSettingsScreen.tsx` (A-070): draw «صرف» from a per-person `owed` read (the route adds `owed: [{ userId, currencyCode, amount }]` beside `totals`) and add a month picker for the table.
- `src/app/api/finance/commission/route.ts` (A-071, A-072): `groupBy` for the totals (and for `payableNow`), grouped by `(userId, currencyCode, status)` — the screen draws its status columns from them, as A-071 says; keep `take` for `entries` only and say when the list is cut; the screen draws one `<Money>` per currency.
- A-080: keep the error of the second read and draw it on the card; replace the calendar read by `groupBy` / `date_trunc` counts; compute `gap` from the included receipts in `statements/route.ts`.
- A-083: align the route registry or the two routes.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`finance/commission-ledger-screen.test.ts`](proofs/finance/commission-ledger-screen.test.ts.md) — A-070 · A-071 · A-072

To write with the fix:

- The proof file's cases must pass.
- «a refused totals read is shown as refused»; a query-count test for the statements list; a guard test «every page's first read accepts one of the page's keys».

**What could break**

- The totals on the screen change wherever they were cut or mixed — a displayed figure, not a stored one.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/app/api/finance/commission/screen-and-door-agree.test.ts`
- `src/components/screens/the-commission-buttons-ask-commission-manage.test.tsx`

169 existing test files import or read the 7 source files this step names; the closest:

- `src/lib/acceptance.test.ts`
- `src/components/screens/the-commission-screen-wears-the-kit.test.tsx`
- `src/lib/commission-settled-promotion.test.ts`
- `src/app/api/finance/statements/the-manual-statement-at-the-doors.test.ts`
- `src/lib/one-page-header.test.tsx`
- `src/lib/the-commission-invariants.test.ts`
- `src/lib/the-menu-follows-the-work.test.ts`
- `src/app/api/finance/statements/a-blank-line-and-an-unknown-word-are-told.test.ts`
- `src/app/api/finance/statements/an-imported-statement-is-told-in-money-not-in-floats.test.ts`
- `src/app/api/finance/statements/the-clean-lines-settle-at-the-approval.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-070](findings/finance.md#a-070) · [A-071](findings/finance.md#a-071) · [A-072](findings/finance.md#a-072) · [A-080](findings/finance.md#a-080) · [A-083](findings/finance.md#a-083). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-25: The commission screens say what is owed

Closes A-070, A-071, A-072, A-080, A-083 of docs/audit/2026-12-oms-audit/01-findings.md (step F-25 of 02-fix-plan.md).

**What must work**
- Commission that became payable after its month ended can be paid without waiting for the same person to earn again.
- «عمولات الشهر» adds every entry of the month, not the newest 1000.
- JOD and USD are never added into one number, and each figure carries its own currency.
- A refused read says it was refused.

**Tests** (each fails before the change and passes after it)
- the audit's proof `finance/commission-ledger-screen.test.ts`, copied into src/ beside the code it tests
- The proof file's cases must pass.
- «a refused totals read is shown as refused»; a query-count test for the statements list; a guard test «every page's first read accepts one of the page's keys».
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- A person owed in two currencies.
- A month with more than 1000 entries.
- A viewer whose country currency differs from the entries'.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- open questions of 03-decisions-for-ahmad.md answered first: D-18
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-26"></a>
### F-26 — A tier commission can become payable

| | |
|---|---|
| Closes | [A-073](findings/finance.md#a-073) (عالي) |
| Risk | high — it pays money that today never leaves |
| Migration | no |
| Money | YES (fixed blocker — the owner's rule first) |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | [D-19](03-decisions-for-ahmad.md#d-19) |
| After | F-07 |

**Findings closed**

- [A-073](findings/finance.md#a-073) — عالي — A tier («شرائح» / period) commission is accrued every hour and can never become payable

**The rule the system must follow**

The owner's rule (D-19) says when a period entry is owed; whatever it is, an entry that can never be paid is not shown as «محتسبة».

**Code change**

- The smallest change for «owed when its period ends»: an arm in `owedTo` / `PROMOTABLE` for `orderId: null, periodEnd: { lte: now }, reversedBy: null`.
- For «never through the system»: the screen says so and the entry does not sit under «محتسبة».

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`finance/a-tier-commission-can-be-paid.test.ts`](proofs/finance/a-tier-commission-can-be-paid.test.ts.md) — A-073

To write with the fix:

- The proof file must pass under the rule chosen.

**What could break**

- Money becomes payable that was never payable before.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/lib/commission-settled-promotion.test.ts`
- `src/lib/commission-period.test.ts`
- `src/lib/jobs/a-bench-earns-no-period-commission.test.ts`

68 existing test files import or read the 3 source files this step names; the closest:

- `src/lib/a-new-member-of-staff-opens-on-clean.test.ts`
- `src/lib/a-return-counts-every-piece.test.ts`
- `src/lib/all-means-all.test.ts`
- `src/lib/analytics-cost-allocation.test.ts`
- `src/lib/commission-payout.test.ts`
- `src/lib/commission.test.ts`
- `src/lib/legacy-take-back.test.ts`
- `src/lib/order-rates.test.ts`
- `src/lib/parcel-swap.test.ts`
- `src/lib/partner-statement.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-073](findings/finance.md#a-073). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-26: A tier commission can become payable

Closes A-073 of docs/audit/2026-12-oms-audit/01-findings.md (step F-26 of 02-fix-plan.md).

**What must work**
- A tier («شرائح») commission follows the rule the owner chose, and the screen says which.

**Tests** (each fails before the change and passes after it)
- the audit's proof `finance/a-tier-commission-can-be-paid.test.ts`, copied into src/ beside the code it tests
- The proof file must pass under the rule chosen.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- A period that ended and was then reversed.
- A person on the bench (`a-bench-earns-no-period-commission.test.ts`).
- A period still running.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- a money figure is on this step's path: the owner's written yes is quoted in the PR, and the PR shows the figure before and after on one example
- open questions of 03-decisions-for-ahmad.md answered first: D-19
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-27"></a>
### F-27 — «قيد عكسي» undoes its owner or is refused

| | |
|---|---|
| Closes | [A-074](findings/finance.md#a-074) (عالي) |
| Risk | medium — it removes a way out people may be using today for mistakes |
| Migration | no |
| Money | YES (a refusal is added; no arithmetic) |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | [D-20](03-decisions-for-ahmad.md#d-20) |
| After | no earlier step |

**Findings closed**

- [A-074](findings/finance.md#a-074) — عالي — «قيد عكسي» on the wallet screen reverses the money of a hand collection, a statement receipt, a payslip or a commission payout and leaves their owners as they were

**The rule the system must follow**

A reversal undoes its owner: money that belongs to a statement, a hand collection, a payslip or a commission payout is reversed through that owner's own undo, not on the wallet screen.

**Code change**

- `reverseMovement` (`src/lib/wallets.ts`) refuses the reference types `STATEMENT`, `MANUAL_COLLECTION`, `PAYSLIP`, `COMMISSION_PERIOD` with a sentence that names the screen to use, until each has its own undo.

**Tests that must fail before and pass after**

To write with the fix:

- `wallets.test.ts`: one case per reference type (refused, nothing written), and a control (a plain hand movement is still reversed).

**What could break**

- Whoever corrects such a mistake from the wallet screen today loses that road until the owner's own undo exists (D-20).

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/lib/wallets.test.ts`

78 existing test files import or read the 4 source files this step names; the closest:

- `src/app/api/finance/wallets/[id]/movements/a-courier-collection-is-not-typed.test.ts`
- `src/app/api/finance/wallets/[id]/movements/a-partner-draw-is-taken-back-only-with-its-key.test.ts`
- `src/app/api/finance/wallets/[id]/movements/a-transfer-leg-is-reversed-with-its-transfer.test.ts`
- `src/app/api/finance/wallets/[id]/movements/route.test.ts`
- `src/app/api/ops/tracking/collect/a-statement-speaks-for-the-order.test.ts`
- `src/app/api/ops/tracking/collect/collect.test.ts`
- `src/lib/money-moves-at-two-doors.test.ts`
- `src/lib/real-date-moves-no-money.test.ts`
- `src/app/api/finance/each-cash-and-settlement-door-asks-its-own-key.test.ts`
- `src/app/api/finance/history/the-history-file-is-the-list.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-074](findings/finance.md#a-074). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-27: «قيد عكسي» undoes its owner or is refused

Closes A-074 of docs/audit/2026-12-oms-audit/01-findings.md (step F-27 of 02-fix-plan.md).

**What must work**
- «قيد عكسي» on the wallet screen cannot leave a statement settled, a collection recorded, a payslip paid or a commission paid out while its money is taken back.

**Tests** (each fails before the change and passes after it)
- `wallets.test.ts`: one case per reference type (refused, nothing written), and a control (a plain hand movement is still reversed).
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- A movement with no reference: reversed as today.
- A movement already reversed.
- A transfer between two wallets.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- a money figure is on this step's path: the owner's written yes is quoted in the PR, and the PR shows the figure before and after on one example
- open questions of 03-decisions-for-ahmad.md answered first: D-20
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-28"></a>
### F-28 — An inbox reply stays with the conversation it was typed in

| | |
|---|---|
| Closes | [A-084](findings/intake.md#a-084) (عالي) · [A-085](findings/intake.md#a-085) (عالي) · [A-089](findings/intake.md#a-089) (عالي) |
| Risk | low for the two reply fixes (screen only); medium for the thread refresh (one more request per tick per open inbox) |
| Migration | no |
| Money | no |
| Stock | no |
| Customer data | no (screen only; drafts stay in memory, never in browser storage) |
| Order creation | no |
| Published contract | no |
| Owner first | [D-21](03-decisions-for-ahmad.md#d-21) (A-089 only: the backlog holds it as RV368 «حمل مقابل تحديث») |
| After | no earlier step |

**Findings closed**

- [A-084](findings/intake.md#a-084) — عالي — WhatsApp inbox: an answer that comes back late is written into whichever conversation is open NOW
- [A-085](findings/intake.md#a-085) — عالي — «رسائل اللاندينج»: one reply box for every conversation — what was typed for one customer sits under the next one and is sent to him
- [A-089](findings/intake.md#a-089) — عالي — the open WhatsApp conversation never refreshes by itself: a customer's new message is not drawn until she presses the row again

**The rule the system must follow**

Every handler remembers the conversation it acted on: after its await it updates the list row and the draft by THAT id and touches the open thread only if it is still the one open; one draft per conversation; the two reads of the inbox do not share a busy flag.

**Code change**

- `WhatsAppInboxScreen.tsx` — `sendMessage` / `sendFile` / `sendTemplate` / `react` / `setBot`: `const convId = selectedId` before the await; `afterSent(convId, …)` maps the list by `convId` and guards `setMessages` / `setSelected` with `selectedIdRef.current === convId`; clear the draft with `delete draftsRef.current[convId]`, empty the box only when still open; on failure keep the text as that conversation's draft and show the error only if still open. `toggleStatus` / `assign`: `setSelected((s) => (s && s.id === id ? { ...s, … } : s))`. `retrySend` sends the kept text to its own conversation (RV2585).
- `LandingChatsScreen.tsx` — `draftsRef: Record<threadId, string>`; `open(t)` shows `draftsRef.current[t.id] ?? ''`; `send` captures `const id = selectedId`, clears the draft by id, and touches `lines` / `selected` / the box only when still open.
- A-089: a second ref for the thread in `loadMessages`; the silent read already asks only for what changed (`?since=<latest stamp>`, `:206-207`).

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`intake/a-reply-in-flight-stays-with-its-own-conversation.test.tsx`](proofs/intake/a-reply-in-flight-stays-with-its-own-conversation.test.tsx.md) — A-084
- [`intake/the-head-of-the-thread-is-the-conversation-that-is-open.test.tsx`](proofs/intake/the-head-of-the-thread-is-the-conversation-that-is-open.test.tsx.md) — A-084
- [`intake/a-landing-chat-reply-stays-with-the-conversation-it-was-typed-in.test.tsx`](proofs/intake/a-landing-chat-reply-stays-with-the-conversation-it-was-typed-in.test.tsx.md) — A-085
- [`intake/the-open-thread-is-asked-for-news-on-every-tick.test.tsx`](proofs/intake/the-open-thread-is-asked-for-news-on-every-tick.test.tsx.md) — A-089

To write with the fix:

- The four proof files must pass.

**What could break**

- One more request per tick per open inbox (each poll re-reads the session, 7 to 10 queries) — the reason the item was held; `src/lib/inbox-pace.ts` holds the 5 → 15 seconds rule.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/components/screens/the-whatsapp-inbox-puts-the-newest-first.test.tsx`
- `src/components/screens/the-whatsapp-inbox-keeps-the-24-hour-rule.test.tsx`
- `src/lib/exposure.test.ts`
- `src/lib/inbox-pace.test.ts`

12 existing test files import or read the 5 source files this step names:

- `src/components/screens/the-whatsapp-inbox-is-on-the-kit.test.tsx`
- `src/components/screens/the-whatsapp-inbox-opens-a-typed-number.test.tsx`
- `src/components/whatsapp/the-thread-draws-every-kind.test.tsx`
- `src/app/api/whatsapp/conversations/start/any-number-opens-its-oms-conversation.test.ts`
- `src/lib/v1/the-landing-chat-inbox.test.ts`
- `src/components/orders/an-order-number-is-drawn-by-one-component.test.ts`
- `src/components/screens/links-is-one-page-with-a-card-each.test.tsx`
- `src/components/shell/the-header-says-how-tall-it-is.test.tsx`
- `src/lib/whatsapp/the-whatsapp-is-not-seen-where-it-does-not-serve.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-084](findings/intake.md#a-084) · [A-085](findings/intake.md#a-085) · [A-089](findings/intake.md#a-089). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-28: An inbox reply stays with the conversation it was typed in

Closes A-084, A-085, A-089 of docs/audit/2026-12-oms-audit/01-findings.md (step F-28 of 02-fix-plan.md).

**What must work**
- A WhatsApp answer that comes back late is written into its own conversation, never into the one open now; the head of the thread is the conversation that is open.
- «رسائل اللاندينج» keeps one draft per conversation: what was typed for one customer never sits under the next one.
- The open WhatsApp conversation shows a customer's new message by itself (per D-21).

**Tests** (each fails before the change and passes after it)
- the audit's proof `intake/a-reply-in-flight-stays-with-its-own-conversation.test.tsx`, copied into src/ beside the code it tests
- the audit's proof `intake/the-head-of-the-thread-is-the-conversation-that-is-open.test.tsx`, copied into src/ beside the code it tests
- the audit's proof `intake/a-landing-chat-reply-stays-with-the-conversation-it-was-typed-in.test.tsx`, copied into src/ beside the code it tests
- the audit's proof `intake/the-open-thread-is-asked-for-news-on-every-tick.test.tsx`, copied into src/ beside the code it tests
- The four proof files must pass.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- She switches conversation while a file is uploading.
- A send that fails after she left: the text is kept as that conversation's draft.
- The 24-hour rule closing the window on the open thread.
- 390px (one pane at a time).

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- open questions of 03-decisions-for-ahmad.md answered first: D-21
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-29"></a>
### F-29 — The Zaki Pages cart order is stood down only when the customer's own order is taken

| | |
|---|---|
| Closes | [A-086](findings/intake.md#a-086) (عالي) |
| Risk | medium — the path in front of order creation at a published contract's door |
| Migration | no |
| Money | no |
| Stock | no (a NEW order holds none) |
| Customer data | no |
| Order creation | YES (the path in front of order creation: fixed blocker — the owner's yes first) |
| Published contract | no (the answers of oms-lp.v1 do not change) |
| Owner first | [D-22](03-decisions-for-ahmad.md#d-22) |
| After | no earlier step |

**Findings closed**

- [A-086](findings/intake.md#a-086) — عالي — Zaki Pages order door: the cart's automatic order is ended «الزبون طلب بنفسه» BEFORE the customer's own order is taken — a refusal after the form leaves no order

**The rule the system must follow**

The automatic order of a cart is stood down only when the engine will take — or has taken — the customer's own order: a refusal never leaves the customer with no order at all.

**Code change**

- Smallest: replace `passesTheForm` by a dry run of the engine's own refusals — one function exported from `src/lib/public-order.ts` that runs the schema AND the post-schema checks (`blankRequired`, the phone length, `resolvePublicLines`, the zero-subtotal rule, `isBlocked`, a read of the slot) and writes nothing; `takeLandingOrder` asks it before `standDownCartOrders`.
- Alternative (D-22): stand down AFTER `createPublicOrder` succeeded — then the two orders coexist for a moment and `handleIntakeDuplicates` (called inside the engine) would see the automatic order as a twin; it needs its own look.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`intake/a-refused-landing-order-leaves-the-cart-order-in-the-queue.test.ts`](proofs/intake/a-refused-landing-order-leaves-the-cart-order-in-the-queue.test.ts.md) — A-086

To write with the fix:

- The proof file must pass (a refused landing order leaves the cart order in the queue).

**What could break**

- Order creation at the Zaki Pages door: the dry run must refuse exactly what the engine refuses, or a cart order is stood down for an order that is then refused (today's hole) or kept beside a taken one.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/lib/a-cart-with-a-name-becomes-an-order.test.ts`
- `src/lib/v1/the-landing-door.test.ts`

47 existing test files import or read the 3 source files this step names; the closest:

- `src/lib/v1/a-landing-key-sees-one-country.test.ts`
- `src/lib/v1/a-landing-key-sees-one-store.test.ts`
- `src/lib/v1/a-landing-order-picks-each-piece.test.ts`
- `src/lib/a-landing-order-may-come-without-a-city.test.ts`
- `src/lib/an-order-is-costed-from-one-place.test.ts`
- `src/lib/public-order-asks-what-the-shop-asks.test.ts`
- `src/lib/public-order-discount.test.ts`
- `src/lib/v1/a-landing-order-carries-its-ad.test.ts`
- `src/lib/v1/a-pages-order-names-its-sender.test.ts`
- `src/lib/a-cart-order-may-come-without-an-address.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-086](findings/intake.md#a-086). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-29: The Zaki Pages cart order is stood down only when the customer's own order is taken

Closes A-086 of docs/audit/2026-12-oms-audit/01-findings.md (step F-29 of 02-fix-plan.md).

**What must work**
- When the customer's own order is refused after the form (a blocked phone, a withdrawn product, the five-minute slot), the cart's automatic order is still in the queue.
- When it is taken, the automatic order is ended «الزبون طلب بنفسه» as today.

**Tests** (each fails before the change and passes after it)
- the audit's proof `intake/a-refused-landing-order-leaves-the-cart-order-in-the-queue.test.ts`, copied into src/ beside the code it tests
- The proof file must pass (a refused landing order leaves the cart order in the queue).
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- The five-minute slot per phone.
- A cart with a name and no phone.
- The duplicates rules see one order, not two (the smallest road), or are taught the pair (the alternative).

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- order creation is on this step's path: the owner's written yes is quoted in the PR before review
- open questions of 03-decisions-for-ahmad.md answered first: D-22
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-30"></a>
### F-30 — The bot's «clear yes» is agreement and nothing else

| | |
|---|---|
| Closes | [A-087](findings/intake.md#a-087) (عالي) · [A-090](findings/intake.md#a-090) (متوسط) |
| Risk | medium — a real yes worded unusually is no longer confirmed (the bot asks again or hands over: the safe side) |
| Migration | no |
| Money | no |
| Stock | indirectly (a confirmation reserves) |
| Customer data | no (no new data reaches the model; `words.ts` is code, not a model) |
| Order creation | no |
| Published contract | no |
| Owner first | [D-23](03-decisions-for-ahmad.md#d-23) |
| After | no earlier step |

**Findings closed**

- [A-087](findings/intake.md#a-087) — عالي — the bot's «clear yes» reads a refusal, a cancel request, a «later» and a question as yes
- [A-090](findings/intake.md#a-090) — متوسط — the bot confirms on the older «yes» when the customer wrote again while the model was thinking

**The rule the system must follow**

A clear yes is agreement and nothing else — never a refusal, a cancel request, a «later» or a question; and the bot confirms only on the customer's LAST word.

**Code change**

- `src/lib/whatsapp/bot/words.ts` only (A-087): refuse when the message carries a negation of the dialect («ماني · مني · مانو · مانا · مالو · ما عاد · بطلت», «ما» + verb), a cancel word («الغ… · كنسل · cancel»), a «later» («بكرا · بعد شوي · استنو · بحكيكم · بخبركم · برد عليكم»), or ends with a question mark (read on the raw text, before `norm` drops it); read «اي» as yes only alone or beside another yes word. A short list of agreement words or a longer list of refusals is D-23. `tools.ts` and `order-door.ts` do not change.
- `engine.ts` (A-090): add `stillLatest()` to the tool context (one `findFirst` of the newest INBOUND non-reaction id compared with `pending[pending.length - 1].id`, plus `botPaused`); `tools.ts` calls it right before each write (confirm, change of offer or address); the practice door passes `async () => true`.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`intake/a-clear-yes-is-not-a-refusal-a-question-or-a-later.test.ts`](proofs/intake/a-clear-yes-is-not-a-refusal-a-question-or-a-later.test.ts.md) — A-087
- [`intake/the-whole-gate-does-not-confirm-on-a-refusal-the-model-misread.test.ts`](proofs/intake/the-whole-gate-does-not-confirm-on-a-refusal-the-model-misread.test.ts.md) — A-087
- [`intake/a-word-that-arrives-while-the-bot-thinks-is-read-before-it-confirms.test.ts`](proofs/intake/a-word-that-arrives-while-the-bot-thinks-is-read-before-it-confirms.test.ts.md) — A-090

To write with the fix:

- The three proof files must pass.

**What could break**

- Fewer automatic confirmations; more hand-overs to a person.
- One extra read per write of the bot.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/lib/whatsapp/bot/words.test.ts`
- `src/lib/whatsapp/bot/the-bot-confirms-only-on-a-clear-yes.test.ts`

5 existing test files import or read the 4 source files this step names:

- `src/lib/whatsapp/bot/the-bot-turn-stops-instead-of-spamming.test.ts`
- `src/lib/whatsapp/bot/the-bots-hourly-cap-is-the-owners-number.test.ts`
- `src/lib/whatsapp/the-company-number-serves-only-its-countries.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-087](findings/intake.md#a-087) · [A-090](findings/intake.md#a-090). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-30: The bot's «clear yes» is agreement and nothing else

Closes A-087, A-090 of docs/audit/2026-12-oms-audit/01-findings.md (step F-30 of 02-fix-plan.md).

**What must work**
- «ما بدي», «الغوه», «بكرا بحكيكم», «بكم التوصيل؟» and their like are not read as yes: no order is confirmed on them.
- When the customer wrote again while the model was thinking, the bot does not confirm on the older yes.

**Tests** (each fails before the change and passes after it)
- the audit's proof `intake/a-clear-yes-is-not-a-refusal-a-question-or-a-later.test.ts`, copied into src/ beside the code it tests
- the audit's proof `intake/the-whole-gate-does-not-confirm-on-a-refusal-the-model-misread.test.ts`, copied into src/ beside the code it tests
- the audit's proof `intake/a-word-that-arrives-while-the-bot-thinks-is-read-before-it-confirms.test.ts`, copied into src/ beside the code it tests
- The three proof files must pass.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- «اي» alone, «اي تمام», «اي بس…».
- A message with both a yes word and a question.
- The bot paused by a person between the read and the write.
- The same list was ported from Zaki Pages' `chat-words.ts` (`words.ts:4`) — another repository, not fixed by this step.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- open questions of 03-decisions-for-ahmad.md answered first: D-23
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-31"></a>
### F-31 — An inbound message the database could not store is not called a duplicate

| | |
|---|---|
| Closes | [A-088](findings/intake.md#a-088) (عالي) |
| Risk | low to medium — the senders redeliver |
| Migration | no |
| Money | no |
| Stock | no |
| Customer data | no |
| Order creation | no (the order doors behind the message are not touched) |
| Published contract | no |
| Owner first | nothing — it can start now |
| After | no earlier step |

**Findings closed**

- [A-088](findings/intake.md#a-088) — عالي — an inbound order message the database could not store is called a «duplicate», answered 200, and is gone

**The rule the system must follow**

Only a unique-key collision is a duplicate; any other failure to store an inbound message is a failure, answered so that the sender tries again.

**Code change**

- `src/lib/telegram/inbound.ts:154-157` and `src/lib/whatsapp/inbound.ts:169-173`: `catch (e) { if (the error is P2002) → duplicate; else throw e; }` — both routes already answer 500 on a throw.
- A permanent error (a value the column refuses) must not make the sender retry for ever: log its code and answer 200 only for those.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`intake/a-telegram-order-the-database-could-not-store-is-not-called-a-duplicate.test.ts`](proofs/intake/a-telegram-order-the-database-could-not-store-is-not-called-a-duplicate.test.ts.md) — A-088

To write with the fix:

- The proof file must pass (Telegram); its twin for the WhatsApp webhook is written with the fix.

**What could break**

- More redeliveries during a database hiccup — bounded by the senders' own backoff.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/lib/telegram/labeled-door.test.ts`
- `src/lib/whatsapp/inbound.test.ts`

18 existing test files import or read the 4 source files this step names; the closest:

- `src/app/api/webhooks/telegram/the-secret-is-checked-before-the-body.test.ts`
- `src/app/api/webhooks/whatsapp/the-signature-is-over-the-raw-body.test.ts`
- `src/lib/telegram/the-owner-command-goes-before-the-order-reader.test.ts`
- `src/lib/telegram/upsell-merge.test.ts`
- `src/app/api/telegram/messages/correct-route.test.ts`
- `src/app/api/telegram/the-connection-is-its-own-key.test.ts`
- `src/lib/a-block-holds-at-every-door.test.ts`
- `src/lib/the-customer-invariants.test.ts`
- `src/lib/the-store-whatsapp-button-follows-its-setting.test.ts`
- `src/lib/we-collect-what-we-advertised.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-088](findings/intake.md#a-088). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-31: An inbound message the database could not store is not called a duplicate

Closes A-088 of docs/audit/2026-12-oms-audit/01-findings.md (step F-31 of 02-fix-plan.md).

**What must work**
- A Telegram order message, or a WhatsApp message, that the database could not store for a passing reason is answered with an error and arrives again; it is not lost as a «duplicate».

**Tests** (each fails before the change and passes after it)
- the audit's proof `intake/a-telegram-order-the-database-could-not-store-is-not-called-a-duplicate.test.ts`, copied into src/ beside the code it tests
- The proof file must pass (Telegram); its twin for the WhatsApp webhook is written with the fix.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- Meta redelivers the whole batch: stored messages are skipped by the pre-check.
- Telegram's redelivery is absorbed by the unique index.
- A message whose value the column refuses for ever.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-32"></a>
### F-32 — The public doors: a withdrawn product, one order per press, the receipt's amount

| | |
|---|---|
| Closes | [A-097](findings/storefront.md#a-097) (عالي) · [A-099](findings/storefront.md#a-099) (متوسط) · [A-104](findings/storefront.md#a-104) (متوسط) |
| Risk | medium to high — the public order doors |
| Migration | maybe (only if the stored key of A-104 is chosen; the v1 idempotency table may be reusable) |
| Money | no (the receipt is display only) |
| Stock | no |
| Customer data | no |
| Order creation | YES (a refusal is added; a stored key is added: fixed blocker — the owner's yes first) |
| Published contract | no |
| Owner first | [D-24](03-decisions-for-ahmad.md#d-24) (A-097) · [D-25](03-decisions-for-ahmad.md#d-25) (A-099) · [D-26](03-decisions-for-ahmad.md#d-26) (A-104) |
| After | no earlier step |
| Whose paths | storefront (the page and the forms — `src/app/lp/**`, `src/components/landing/**`, `src/components/storefront/**` — are the storefront overhaul's paths: those parts are done on its branch or with its agreement; the door `src/app/api/public/landing-pages/[slug]/orders/route.ts` and `src/lib/public-order.ts` are not) |

**Findings closed**

- [A-097](findings/storefront.md#a-097) — عالي — A published landing page keeps taking orders for a product set «غير نشط» or «نفد المخزون», and for a store that is not active
- [A-099](findings/storefront.md#a-099) — متوسط — The receipt after the order prints the page's price, not the amount the order was taken at
- [A-104](findings/storefront.md#a-104) — متوسط — A lost or slow answer turns a taken order into an error on retry: no receipt, no Purchase, the cart stays full

**The rule the system must follow**

The product's status is asked by every public door, in the door's own read; one press is one order and its answer can be asked for again; the receipt is the server's.

**Code change**

- A-097: add `status` to the product (and store) select in `src/app/api/public/landing-pages/[slug]/orders/route.ts:87-104` and refuse 409 with the door's existing sentence (`:109`, «هذه الصفحة لا تقبل الطلبات حاليًا») — which statuses stop the sale is D-24; `LandingPageView.tsx` draws the form closed with the same sentence when the product is not on sale.
- A-104: the two forms create a key once per filled form and send it; `createPublicOrder` stores the first answer per (door scope, key) and replays it (the mechanism of `src/lib/v1/idempotency.ts`). Smallest step, no stored key: treat 429 from `pub_order_dup` as a notice, not an error, and clear the cart.
- A-099: `OrderForm.tsx:552` keeps the server's answer (`placedTotal`) and draws `:951` from it; when it differs from the figure shown before the press, add one line (refusing instead is D-25).

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`intake/a-page-of-a-withdrawn-product-takes-no-order.test.ts`](proofs/intake/a-page-of-a-withdrawn-product-takes-no-order.test.ts.md) — A-097
- [`storefront/the-landing-door-refuses-a-withdrawn-product.test.ts`](proofs/storefront/the-landing-door-refuses-a-withdrawn-product.test.ts.md) — A-097
- [`storefront/the-receipt-says-what-the-order-was-taken-at.test.tsx`](proofs/storefront/the-receipt-says-what-the-order-was-taken-at.test.tsx.md) — A-099

Scripts and outputs of the audit to run again on the branch (local copy only):

- [`runtime/sf02.mjs`](proofs/runtime/sf02.mjs.md) — A-097

To write with the fix:

- The two proof files for A-097 must pass; `proofs/runtime/sf02.mjs.md` re-run: refused.
- A door test (same key twice → one order, same answer) and a form test (a retry after a rejected fetch ends on the receipt).
- The proof file for the receipt must pass.

**What could break**

- A page whose product is marked «نفد المخزون» stops converting at once if D-24 says so.
- A stored key at the public door is a write in front of order creation.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/lib/v1/the-landing-door.test.ts`
- `src/components/landing/the-order-form-reads-like-a-youcan-form.test.tsx`

108 existing test files import or read the 12 source files this step names; the closest:

- `src/lib/v1/a-landing-key-sees-one-country.test.ts`
- `src/lib/v1/a-landing-key-sees-one-store.test.ts`
- `src/lib/every-public-door-asks-what-the-shop-asks.test.ts`
- `src/lib/v1/a-landing-order-carries-its-ad.test.ts`
- `src/lib/v1/a-landing-order-picks-each-piece.test.ts`
- `src/lib/v1/a-pages-order-names-its-sender.test.ts`
- `src/app/s/shop-and-cart.test.tsx`
- `src/components/screens/the-products-list-wears-the-kit.test.tsx`
- `src/lib/v1/a-replies-key-sees-one-store.test.ts`
- `src/lib/v1/the-five-doors.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-097](findings/storefront.md#a-097) · [A-099](findings/storefront.md#a-099) · [A-104](findings/storefront.md#a-104). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-32: The public doors: a withdrawn product, one order per press, the receipt's amount

Closes A-097, A-099, A-104 of docs/audit/2026-12-oms-audit/01-findings.md (step F-32 of 02-fix-plan.md).

**What must work**
- A published landing page of a product the owner withdrew takes no order and says so (per D-24).
- A lost or slow answer does not turn a taken order into an error on retry: the customer sees the receipt, the Purchase event fires once and the cart empties.
- The receipt prints the amount the order was taken at.

**Tests** (each fails before the change and passes after it)
- the audit's proof `intake/a-page-of-a-withdrawn-product-takes-no-order.test.ts`, copied into src/ beside the code it tests
- the audit's proof `storefront/the-landing-door-refuses-a-withdrawn-product.test.ts`, copied into src/ beside the code it tests
- the audit's proof `storefront/the-receipt-says-what-the-order-was-taken-at.test.tsx`, copied into src/ beside the code it tests
- The two proof files for A-097 must pass; `proofs/runtime/sf02.mjs.md` re-run: refused.
- A door test (same key twice → one order, same answer) and a form test (a retry after a rejected fetch ends on the receipt).
- The proof file for the receipt must pass.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- A store that is stopped.
- A product «نفد المخزون» that the owner wants to keep selling (D-24).
- The five-minute slot per phone still applies.
- The price changed between opening the page and pressing the button (D-25).

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- order creation is on this step's path: the owner's written yes is quoted in the PR before review
- a migration, if this step writes one, is additive, hand-written, with a rollback file; it stops at the coordinator before it is applied anywhere
- open questions of 03-decisions-for-ahmad.md answered first: D-24, D-25, D-26
- paths of the storefront overhaul are changed only on its branch or with its owner's agreement, quoted in the PR
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-33"></a>
### F-33 — One store-day everywhere

| | |
|---|---|
| Closes | [A-114](findings/admin.md#a-114) (متوسط) · [A-115](findings/admin.md#a-115) (متوسط) · [A-116](findings/admin.md#a-116) (متوسط) |
| Risk | medium — every report's daily numbers move by the 00:00–03:00 slice once |
| Migration | no |
| Money | a displayed figure only (which day an order is counted on; nothing stored changes) |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | [D-27](03-decisions-for-ahmad.md#d-27) |
| After | no earlier step |

**Findings closed**

- [A-114](findings/admin.md#a-114) — متوسط — «اليوم», «أمس» and every picked day are cut at the server's midnight (UTC), three hours after the store's: the dashboard, the «تاريخ الطلب» filter with its counters and arrows, and «أكّدتها اليوم» on «شغلي»
- [A-115](findings/admin.md#a-115) — متوسط — «اليوم» and «غداً» are taken from the UTC date on 15 client lines: between 00:00 and 03:00 store time «بكرة» is today and yesterday can be picked
- [A-116](findings/admin.md#a-116) — متوسط — Every page throws a React hydration error for browsers in Damascus or Amman: the watermark prints the local clock on the server (UTC) and on the client

**The rule the system must follow**

The day of a store's number is the store's day: one «اليوم», from the server, in the store's timezone — and nothing that reads the clock is rendered on the server.

**Code change**

- A-114 (RV2515): `getDateRange(filter, timeZone)` built on `dayRange` / `profitWindow` (`profit-to-date.ts`, `real-date.ts`); every caller passes `country.timezone` from `requireContext`; `answerAnalytics` gets the country; `campaignWindow` likewise; the `heavyOnce` key includes the zone. `src/app/api/confirmation/mine/route.ts`: `storeDayOf(now, country.timezone)` (for `?day=`, `zonedTimeToInstant`); the scorecard window the same; the orders list's «تاريخ الطلب» bounds from the same helper.
- A-115: replace the 15 client derivations of «today» (`toISOString().slice(0, 10)`) with `localDayKey(new Date(…))` or a store-zone helper fed by the shell's country; a guard test «no `toISOString().slice(0, 10)` of now in `src/components`» (display lines listed as exceptions or fixed too).
- A-116: `Watermark.tsx` starts with an empty stamp and sets the text in `useEffect`.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`admin/the-tiles-and-the-chart-cut-the-same-day-at-the-stores-midnight.test.ts`](proofs/admin/the-tiles-and-the-chart-cut-the-same-day-at-the-stores-midnight.test.ts.md) — A-114
- [`confirmation/todays-confirmed-and-todays-numbers-start-the-day-together.test.ts`](proofs/confirmation/todays-confirmed-and-todays-numbers-start-the-day-together.test.ts.md) — A-114

Scripts and outputs of the audit to run again on the branch (local copy only):

- [`runtime/tz-hydration.mjs`](proofs/runtime/tz-hydration.mjs.md) — A-116

To write with the fix:

- The two proof files must pass (the tiles and the chart cut the same day at the store's midnight; today's confirmed and today's numbers start the day together).
- Update `src/lib/analytics-window.test.ts:78`; 00:30 and month-edge cases per door; a fixed clock at 22:30Z for «بكرة», the postpone default and the expense default.
- A render test that the server markup of the watermark holds no time; `proofs/runtime/tz-hydration.mjs.md` re-run shows 0 errors in the three zones.

**What could break**

- Every daily number of every report moves by the three-hour slice once (D-27 tells the owner before it happens).
- The expense DATE default changes between 00:00 and 03:00.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/lib/analytics-window.test.ts`
- `src/app/api/analytics/all-means-all-door.test.ts`
- `src/app/api/analytics/the-board-answer-is-computed-once-in-the-lane.test.ts`

290 existing test files import or read the 22 source files this step names; the closest:

- `src/lib/three-calls-that-reached-nobody.test.ts`
- `src/components/screens/the-money-screens-fit-a-phone.test.tsx`
- `src/app/api/orders/her-order-opens-and-a-colleagues-does-not.test.ts`
- `src/components/screens/the-desk-lists-show-the-order.test.tsx`
- `src/components/screens/the-desk-says-one-counter.test.tsx`
- `src/components/ui/DateRange.query.test.ts`
- `src/components/screens/confirmation/the-desk-tabs-and-the-done-list.test.tsx`
- `src/components/screens/the-dashboard-is-today.test.tsx`
- `src/components/screens/the-desk-locks-a-no-answer-until-the-call-is-proven.test.tsx`
- `src/components/screens/the-desk-prints-the-servers-plan-words.test.tsx`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-114](findings/admin.md#a-114) · [A-115](findings/admin.md#a-115) · [A-116](findings/admin.md#a-116). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-33: One store-day everywhere

Closes A-114, A-115, A-116 of docs/audit/2026-12-oms-audit/01-findings.md (step F-33 of 02-fix-plan.md).

**What must work**
- «اليوم», «أمس» and every picked day are cut at the store's midnight on the dashboard, the orders list, «شغلي» and the reports.
- Between 00:00 and 03:00 store time «بكرة» is tomorrow and «اليوم» is today on every client default.
- No page throws a hydration error for a browser in Damascus or Amman.

**Tests** (each fails before the change and passes after it)
- the audit's proof `admin/the-tiles-and-the-chart-cut-the-same-day-at-the-stores-midnight.test.ts`, copied into src/ beside the code it tests
- the audit's proof `confirmation/todays-confirmed-and-todays-numbers-start-the-day-together.test.ts`, copied into src/ beside the code it tests
- The two proof files must pass (the tiles and the chart cut the same day at the store's midnight; today's confirmed and today's numbers start the day together).
- Update `src/lib/analytics-window.test.ts:78`; 00:30 and month-edge cases per door; a fixed clock at 22:30Z for «بكرة», the postpone default and the expense default.
- A render test that the server markup of the watermark holds no time; `proofs/runtime/tz-hydration.mjs.md` re-run shows 0 errors in the three zones.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- A store in another zone than the server.
- The month's first and last day.
- Other readers of `local-day.ts` keep the old edge until moved (RV2515 lists them) — the PR lists what it moved.
- «7 أيام» and «30 يوماً» count 8 and 31 days on the server today (a decision listed in 03, not changed here).

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- open questions of 03-decisions-for-ahmad.md answered first: D-27
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-34"></a>
### F-34 — The reports say what they measured

| | |
|---|---|
| Closes | [A-110](findings/admin.md#a-110) (عالي) · [A-111](findings/admin.md#a-111) (عالي) · [A-113](findings/admin.md#a-113) (متوسط) |
| Risk | medium — displayed money figures change; one additive column |
| Migration | YES for A-111 (one nullable column `AdAccount.currency`, additive, with rollback; it stops at the coordinator) |
| Money | a displayed figure only (the figures shown change; nothing stored is recomputed) |
| Stock | no |
| Customer data | no (the summary sent to the model holds no customer; checked `analytics.ts:642-662`) |
| Order creation | no |
| Published contract | no |
| Owner first | [D-28](03-decisions-for-ahmad.md#d-28) (A-110) · [D-29](03-decisions-for-ahmad.md#d-29) (A-111) · [D-30](03-decisions-for-ahmad.md#d-30) (A-113) |
| After | F-33 (the store-day) |

**Findings closed**

- [A-110](findings/admin.md#a-110) — عالي — «الحملات»: «أُنفق» is the campaign's spend since it began, set against the orders of the chosen period — and the screen opens on «اليوم»
- [A-111](findings/admin.md#a-111) — عالي — Spend pulled from the ad platform is in the ad ACCOUNT's currency, but is stored, labelled and subtracted as the STORE's currency
- [A-113](findings/admin.md#a-113) — متوسط — «ملخّص اليوم» is the last 90 days of every store, with different currencies added together, and is sent to the model as «لليوم»

**The rule the system must follow**

Spend and revenue are read over the same days; a figure is never shown under a currency it was not measured in; a summary reads the day it names.

**Code change**

- A-110: for linked campaigns sum `ad_spend_days` (`campaignId` = `externalId`, `date` in the window; the 00:10 / 06:00 pulls already fill it) in the GET; for typed campaigns per D-28 (total only under «كل الوقت» and «—» elsewhere, or spread over the campaign's days); say «منذ …» when the pulled days do not cover the campaign.
- A-111: store `currency` on `AdAccount` at connect (nullable); at sync per D-29 — refuse to subtract when it differs from the store's and show «أُنفق 120 USD» with «الفرق —», or convert with the day's stored rate (`exchange-rates.ts`) and say «بسعر …». A null currency is «unknown» and is asked once.
- A-113: `{ period: 'today' }` cut in each store's timezone, one `aiContext` per store (or per currency, D-30) excluding `isTest`, keyed by the local date; each figure with its own currency; keep the keys the screen reads (`total_orders`, `revenue`, `net_profit`) per store.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`admin/the-campaigns-header-spends-only-what-the-period-spent.test.ts`](proofs/admin/the-campaigns-header-spends-only-what-the-period-spent.test.ts.md) — A-110
- [`admin/the-summary-of-today-is-built-from-today.test.ts`](proofs/admin/the-summary-of-today-is-built-from-today.test.ts.md) — A-113

To write with the fix:

- The two proof files must pass (the campaigns header spends only what the period spent; the summary of today is built from today).
- «a typed campaign on اليوم»; «connect USD to a JOD store → the GET never returns a `net` mixing them»; «two stores of different currencies are never one sum»; one for the bench.

**What could break**

- The numbers on «الحملات» and in the summary change — they were wrong, and the owner should hear it before he sees it.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/lib/campaigns.test.ts`
- `src/lib/analytics-window.test.ts`

69 existing test files import or read the 12 source files this step names; the closest:

- `src/app/api/ai/the-assistant-follows-the-employee.test.ts`
- `src/components/screens/the-intelligence-and-assistant-wear-the-kit.test.tsx`
- `src/lib/a-campaign-says-what-it-sells.test.ts`
- `src/app/api/growth/campaigns/the-campaign-doors-ask-their-own-key.test.ts`
- `src/lib/ads/a-manual-account-has-no-connection.test.ts`
- `src/lib/assistant-arabic.test.ts`
- `src/app/api/ai/chat/scope.test.ts`
- `src/components/settings/the-sensitive-buttons-ask-their-own-key.test.tsx`
- `src/lib/ads/an-old-campaign-does-not-stop-the-spend.test.ts`
- `src/lib/zod-patch.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-110](findings/admin.md#a-110) · [A-111](findings/admin.md#a-111) · [A-113](findings/admin.md#a-113). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-34: The reports say what they measured

Closes A-110, A-111, A-113 of docs/audit/2026-12-oms-audit/01-findings.md (step F-34 of 02-fix-plan.md).

**What must work**
- «الحملات» sets the spend of the chosen period against the orders of the same period.
- Spend pulled in the ad account's currency is never subtracted as the store's currency without saying so.
- «ملخّص اليوم» is today's, per store, with no currencies added together, and what is sent to the model as «لليوم» is today's.

**Tests** (each fails before the change and passes after it)
- the audit's proof `admin/the-campaigns-header-spends-only-what-the-period-spent.test.ts`, copied into src/ beside the code it tests
- the audit's proof `admin/the-summary-of-today-is-built-from-today.test.ts`, copied into src/ beside the code it tests
- The two proof files must pass (the campaigns header spends only what the period spent; the summary of today is built from today).
- «a typed campaign on اليوم»; «connect USD to a JOD store → the GET never returns a `net` mixing them»; «two stores of different currencies are never one sum»; one for the bench.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- A campaign older than the first pull reads low: the screen says «منذ …».
- Existing ad accounts with no stored currency.
- A store with no order today.
- The stored `metricsJson` shape.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- a migration, if this step writes one, is additive, hand-written, with a rollback file; it stops at the coordinator before it is applied anywhere
- open questions of 03-decisions-for-ahmad.md answered first: D-28, D-29, D-30
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-35"></a>
### F-35 — A dialog with typed input is not dismissed by accident

| | |
|---|---|
| Closes | [A-015](findings/orders.md#a-015) (متوسط) · [A-133](findings/frontend.md#a-133) (متوسط) |
| Risk | medium — the kit `Modal` is shared by every screen; both changes are opt-in or invisible to a single dialog |
| Migration | no |
| Money | no |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | nothing — it can start now |
| After | no earlier step |

**Findings closed**

- [A-015](findings/orders.md#a-015) — متوسط — one Escape closes the form on top AND the order window; closing the window (X, scrim, Escape) drops every draft without a question
- [A-133](findings/frontend.md#a-133) — متوسط — A stray press beside a form dialog, or one Escape, throws away everything typed: the kit `Modal` has no dirty guard — «طلب سريع جديد» and the large stock-count forms

**The rule the system must follow**

One Escape closes one dialog — the one on top; and a dialog with a changed field is not dismissed by the backdrop, Escape or ✕ without a question.

**Code change**

- `src/components/ui/Modal.tsx`: a module-level stack of open modals (push on open, pop on close); only the last one handles Escape and Tab.
- `Modal` gets an optional `dirty` prop: when true the backdrop does nothing and Escape / ✕ ask through the existing `useConfirm` (the WaybillEditor's own sentence).
- Pass `dirty` from `CreateOrderModal` and `AiOrderModal` (and stop wiping on open when the last close was not a success), then from the long forms: the count sheet's `SheetDialog` (`typed` ≠ what was loaded), `OpeningCountDialog`, `PlacementSheet`, the transfer `ReceiveDialog`, `SendDialog` / `RequestDialog`, and `ProductVerifyEditor.onBack`.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`frontend/one-escape-closes-one-dialog.test.tsx`](proofs/frontend/one-escape-closes-one-dialog.test.tsx.md) — A-015
- [`orders/escape-closes-only-the-dialog-on-top.test.tsx`](proofs/orders/escape-closes-only-the-dialog-on-top.test.tsx.md) — A-015
- [`frontend/a-stray-press-does-not-throw-away-a-typed-order.test.tsx`](proofs/frontend/a-stray-press-does-not-throw-away-a-typed-order.test.tsx.md) — A-133
- [`inventory/escape-on-the-count-sheet-does-not-drop-what-i-typed.test.tsx`](proofs/inventory/escape-on-the-count-sheet-does-not-drop-what-i-typed.test.tsx.md) — A-133

Scripts and outputs of the audit to run again on the branch (local copy only):

- [`runtime/back-refresh.mjs`](proofs/runtime/back-refresh.mjs.md) — A-015

To write with the fix:

- The four proof files must pass.
- «X over a draft asks»; «a clean dialog still closes on Escape»; one «Escape with unsaved input asks» per form that passes `dirty`.

**What could break**

- Every dialog of the app goes through `Modal`: the stack must not swallow Escape for a single dialog. `src/components/ui/Sheet.test.tsx:99` pins the present behaviour for one dialog.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/components/ui/Sheet.test.tsx`

314 existing test files import or read the 26 source files this step names; the closest:

- `src/components/orders/a-refused-call-or-lock-is-said.test.tsx`
- `src/components/orders/the-arrows-are-not-drawn-greyed.test.tsx`
- `src/components/orders/the-cost-panel-follows-the-finance-key.test.tsx`
- `src/components/orders/the-order-sheet-reads-in-phone-order.test.tsx`
- `src/components/orders/the-sheet-asks-nothing-on-an-open-trolley.test.tsx`
- `src/components/orders/the-sheet-offers-the-delivery-box-while-the-parcel-is-here.test.tsx`
- `src/components/orders/the-sheet-says-who-holds-the-order.test.tsx`
- `src/components/orders/the-order-cards-fit-a-phone.test.tsx`
- `src/components/orders/the-holders-own-window-says-it-applies-at-once.test.tsx`
- `src/components/screens/the-bar-sits-where-the-thumb-is.test.tsx`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-015](findings/orders.md#a-015) · [A-133](findings/frontend.md#a-133). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-35: A dialog with typed input is not dismissed by accident

Closes A-015, A-133 of docs/audit/2026-12-oms-audit/01-findings.md (step F-35 of 02-fix-plan.md).

**What must work**
- Declining a question asked from inside the order window closes the question only, not the order window.
- A stray press beside «طلب سريع جديد», or one Escape, asks before throwing away a typed order.
- The same for the stock count sheet and the other long forms listed.

**Tests** (each fails before the change and passes after it)
- the audit's proof `frontend/one-escape-closes-one-dialog.test.tsx`, copied into src/ beside the code it tests
- the audit's proof `orders/escape-closes-only-the-dialog-on-top.test.tsx`, copied into src/ beside the code it tests
- the audit's proof `frontend/a-stray-press-does-not-throw-away-a-typed-order.test.tsx`, copied into src/ beside the code it tests
- the audit's proof `inventory/escape-on-the-count-sheet-does-not-drop-what-i-typed.test.tsx`, copied into src/ beside the code it tests
- The four proof files must pass.
- «X over a draft asks»; «a clean dialog still closes on Escape»; one «Escape with unsaved input asks» per form that passes `dirty`.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- A clean dialog closes on Escape and on the backdrop exactly as today.
- Three stacked dialogs (window → form → question).
- Focus returns to the dialog below after the top one closes.
- 390px: the sheet variant.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-36"></a>
### F-36 — What the rules engine reads

| | |
|---|---|
| Closes | [A-036](findings/rules.md#a-036) (متوسط) · [A-037](findings/rules.md#a-037) (متوسط) · [A-038](findings/rules.md#a-038) (متوسط) · [A-039](findings/rules.md#a-039) (متوسط) · [A-041](findings/rules.md#a-041) (متوسط) · [A-042](findings/rules.md#a-042) (منخفض) |
| Risk | low to medium — pure functions with property tests; one change in what is reported to the ad platform |
| Migration | no |
| Money | no (no amount changes; a conversion that should not be reported is not reported) |
| Stock | no |
| Customer data | no |
| Order creation | no (the order-creation door is not touched) |
| Published contract | no |
| Owner first | nothing — it can start now |
| After | no earlier step |

**Findings closed**

- [A-036](findings/rules.md#a-036) — متوسط — the conversion of an order the duplicates rule cancelled is still queued and sent to the ad platform
- [A-037](findings/rules.md#a-037) — متوسط — a «keep one» duplicates rule with no «مرحلة» chip makes «جرّب على أمس» answer 500 and loses the import's decision
- [A-038](findings/rules.md#a-038) — متوسط — a rule that pulls nothing cannot be edited in «الخصائص»; the list policy's two numbers have no screen
- [A-039](findings/rules.md#a-039) — متوسط — «شغّل/طفّي قاعدة» and «بدّل الخطة» are read from a rule whose own conditions are false
- [A-041](findings/rules.md#a-041) — متوسط — a night window on a named day («الخميس 22:00 → 02:00») runs on the wrong small hours
- [A-042](findings/rules.md#a-042) — منخفض — outside the hours of the owner's list-policy rule the job runs the old 3 days / one shift

**The rule the system must follow**

No conversion is queued for an order the duplicates rule cancelled; a «keep one» verdict with no open order keeps the reference order and cancels nothing; a form never adds an action the rule did not have; a switch counts only from a rule that is a layer now; a night window belongs to the day it starts on; the list-policy numbers come from the enabled rule whatever the hour.

**Code change**

- `conversions/emit.ts`: `queueConversions` reads the order's state and writes the row SKIPPED with the duplicate reason when the cancel carries `DUPLICATE_CANCEL_MARK`; `deliverConversion` re-checks before sending. Key on the mark, not on the reason code (a person's own «مكرر» refusal stays as today).
- `rules-engine/duplicates/plan.ts`: `if (open.length === 0) return { ...plan, keepId: primary.id };` before the three «keep one» cases.
- `rule-form.ts › ruleOfForm`: keep `keep.then` when the rule's trigger is not PULL; `RuleBuilderCard` and the inspector skip or show read-only a non-pull rule; a small form for `LIST_POLICY` (two numbers inside `LIST_POLICY_LIMITS`, and its cadence) beside «قواعد المكرر».
- `resolve.ts`, first pass: a SWITCH_RULE / SWITCH_PLAN is read only from a rule whose own conditions hold (`!r.filters || residual(r.filters, facts) !== false`).
- `scheduleFits`: for a window with `from > to`, the minutes before `to` belong to the previous calendar day (weekday and date range tested against the day before); the same shift in `conflicts.ts` (`:139`, spans) and `segments.ts`.
- `list-policy.ts › listPolicyOf`: pick the rule by `holdsPolicy` alone and return a «not now» flag that `policyDue` reads when `scheduleFits` is false.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`rules/a-duplicate-the-rule-cancelled-at-the-public-door-owes-the-ad-platform-nothing.test.ts`](proofs/rules/a-duplicate-the-rule-cancelled-at-the-public-door-owes-the-ad-platform-nothing.test.ts.md) — A-036
- [`rules/a-verdict-on-orders-none-of-which-is-open-is-still-a-decision.test.ts`](proofs/rules/a-verdict-on-orders-none-of-which-is-open-is-still-a-decision.test.ts.md) — A-037
- [`rules/the-inspector-edits-a-rule-that-pulls-nothing.test.ts`](proofs/rules/the-inspector-edits-a-rule-that-pulls-nothing.test.ts.md) — A-038
- [`rules/a-switch-is-read-only-from-a-rule-whose-conditions-hold.test.ts`](proofs/rules/a-switch-is-read-only-from-a-rule-whose-conditions-hold.test.ts.md) — A-039
- [`rules/a-night-window-belongs-to-the-day-it-starts-on.test.ts`](proofs/rules/a-night-window-belongs-to-the-day-it-starts-on.test.ts.md) — A-041
- [`rules/the-owners-list-policy-is-not-swapped-for-the-old-numbers-outside-its-hours.test.ts`](proofs/rules/the-owners-list-policy-is-not-swapped-for-the-old-numbers-outside-its-hours.test.ts.md) — A-042

To write with the fix:

- The six proof files must pass.
- The plan's property test extended to a non-open new order.

**What could break**

- Stores that already wrote a night-window rule: its small hours move to the right night once.
- `resolve.test.ts:437-452` (switches with no condition) and `resolve.test.ts:273` must stay green.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/lib/confirmation-center/rules-engine/resolve.test.ts`
- `src/lib/confirmation-center/rules-engine/the-rules-hold-their-guarantees-for-any-owner.property.test.ts`
- `src/lib/confirmation-center/rules-engine/duplicates/the-plan-never-breaks-the-protections.property.test.ts`

142 existing test files import or read the 12 source files this step names; the closest:

- `src/lib/confirmation-center/rules-engine/the-default-rules-are-data-and-install-through-the-guard.test.ts`
- `src/lib/confirmation-center/rules-engine/duplicates/the-writer-carries-the-plan-out-under-the-protections.test.ts`
- `src/lib/confirmation-center/rules-engine/gate.test.ts`
- `src/lib/confirmation-center/rules-engine/materials.test.ts`
- `src/lib/confirmation-center/rules-engine/oneoff.test.ts`
- `src/lib/confirmation-center/rules-engine/pull-filter.test.ts`
- `src/lib/confirmation-center/rules-engine/the-relative-schedule-counts-from-the-saved-day.test.ts`
- `src/lib/confirmation-center/rules-engine/the-team-time-and-roles-materials.test.ts`
- `src/lib/confirmation-center/rules-engine/the-triggers-carry-the-intake-and-the-periodic-rules.proof.test.ts`
- `src/lib/confirmation-center/rules-engine/the-triggers-decide-the-duplicates-on-all-seven-doors.proof.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-036](findings/rules.md#a-036) · [A-037](findings/rules.md#a-037) · [A-038](findings/rules.md#a-038) · [A-039](findings/rules.md#a-039) · [A-041](findings/rules.md#a-041) · [A-042](findings/rules.md#a-042). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-36: What the rules engine reads

Closes A-036, A-037, A-038, A-039, A-041, A-042 of docs/audit/2026-12-oms-audit/01-findings.md (step F-36 of 02-fix-plan.md).

**What must work**
- A duplicate the rule cancelled at a public door sends nothing to the ad platform.
- «جرّب على أمس» answers for a «keep one» rule with no «مرحلة» chip, and the import's decision is recorded.
- «سياسة قوايم الاسترجاع» can be renamed in «الخصائص» and still pulls nothing; its two numbers have a form.
- «شغّل/طفّي قاعدة» and «بدّل الخطة» act only when their rule's conditions hold.
- «الخميس من 22:00 لـ02:00» is on at 01:00 after that midnight and off at 01:00 on Thursday morning.
- Outside the hours of the owner's list-policy rule the job does not run the old 3 days / one shift in its place.

**Tests** (each fails before the change and passes after it)
- the audit's proof `rules/a-duplicate-the-rule-cancelled-at-the-public-door-owes-the-ad-platform-nothing.test.ts`, copied into src/ beside the code it tests
- the audit's proof `rules/a-verdict-on-orders-none-of-which-is-open-is-still-a-decision.test.ts`, copied into src/ beside the code it tests
- the audit's proof `rules/the-inspector-edits-a-rule-that-pulls-nothing.test.ts`, copied into src/ beside the code it tests
- the audit's proof `rules/a-switch-is-read-only-from-a-rule-whose-conditions-hold.test.ts`, copied into src/ beside the code it tests
- the audit's proof `rules/a-night-window-belongs-to-the-day-it-starts-on.test.ts`, copied into src/ beside the code it tests
- the audit's proof `rules/the-owners-list-policy-is-not-swapped-for-the-old-numbers-outside-its-hours.test.ts`, copied into src/ beside the code it tests
- The six proof files must pass.
- The plan's property test extended to a non-open new order.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- A person's own «مكرر» refusal (no mark) still reports as today.
- A conversion already sent cannot be taken back (unchanged).
- Rules saved today with weekdays and a night window change the two hours they cover — none of the ready rules has a window.
- The seeded property tests (one answer however the document is ordered).

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-37"></a>
### F-37 — The daily closing reads the store's day and names the state it read

| | |
|---|---|
| Closes | [A-076](findings/finance.md#a-076) (متوسط) · [A-077](findings/finance.md#a-077) (متوسط) |
| Risk | low to medium |
| Migration | no (the column stays a calendar date; only the window changes) |
| Money | no |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | nothing — it can start now |
| After | F-33 (the one store-day helper) |

**Findings closed**

- [A-076](findings/finance.md#a-076) — متوسط — The daily closing reads the UTC day: the two-hands rule misses the approver's own movement between 00:00 and 03:00 local, blocks her for a movement of the next local day, and a count is accepted for any date
- [A-077](findings/finance.md#a-077) — متوسط — A count that lands with the approval rewrites the figures of an APPROVED closing

**The rule the system must follow**

The day is the store's day, and a write names the state it read: an approved closing is never rewritten.

**Code change**

- `src/app/api/finance/closing/route.ts`: build the window with the store's timezone (the helper `profit-to-date.ts` already uses), refuse a future date, and read own movements `createdAt > (last approved closing's approvedAt)`; `ClosingScreen.tsx:46` — the store's today; `closing-reminder.ts:18` moves with it.
- Replace the upsert's update arm by `updateMany({ where: { walletId, date, status: { not: 'APPROVED' } } })` + create-on-missing, with the unique index as backstop.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`finance/the-daily-closing-day.test.ts`](proofs/finance/the-daily-closing-day.test.ts.md) — A-076 · A-077

To write with the fix:

- The proof file's cases must pass.

**What could break**

- The window of a closing moves by three hours once; the reminder moves with it.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/app/api/finance/finance-gates.test.ts`

11 existing test files import or read the 2 source files this step names:

- `src/components/screens/finance/the-daily-closing-wears-the-kit.test.tsx`
- `src/components/screens/finance/a-control-is-drawn-for-the-key-its-door-asks.test.tsx`
- `src/app/api/finance/each-cash-and-settlement-door-asks-its-own-key.test.ts`
- `src/components/screens/the-money-screens-fit-a-phone.test.tsx`
- `src/lib/empty-where-it-was-bare.test.tsx`
- `src/lib/error-placement.test.ts`
- `src/lib/money-decimals.test.ts`
- `src/lib/one-page-header.test.tsx`
- `src/lib/real-date-moves-no-money.test.ts`
- `src/lib/the-one-thing-and-the-way-on.test.tsx`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-076](findings/finance.md#a-076) · [A-077](findings/finance.md#a-077). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-37: The daily closing reads the store's day and names the state it read

Closes A-076, A-077 of docs/audit/2026-12-oms-audit/01-findings.md (step F-37 of 02-fix-plan.md).

**What must work**
- The two-hands rule sees the approver's own movement between 00:00 and 03:00 local.
- A count that lands with the approval does not rewrite an APPROVED closing.
- A closing for a future date is refused.

**Tests** (each fails before the change and passes after it)
- the audit's proof `finance/the-daily-closing-day.test.ts`, copied into src/ beside the code it tests
- The proof file's cases must pass.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- Closings already stored are keyed by a UTC-midnight date: kept as calendar dates.
- A store in Amman and one in Damascus.
- Two people count the same wallet at once.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-38"></a>
### F-38 — An expense is written once, in its own currency

| | |
|---|---|
| Closes | [A-075](findings/finance.md#a-075) (متوسط) · [A-078](findings/finance.md#a-078) (متوسط) |
| Risk | medium — a migration for the currency |
| Migration | YES for A-075 (a currency and an equivalent on `Expense`, additive, with rollback; it stops at the coordinator) and only for the key-column variant of A-078 |
| Money | YES |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | [D-31](03-decisions-for-ahmad.md#d-31) |
| After | no earlier step |

**Findings closed**

- [A-075](findings/finance.md#a-075) — متوسط — An expense paid from a wallet of another currency is subtracted from the store's profit as if it were the store's currency
- [A-078](findings/finance.md#a-078) — متوسط — «سجّل مصروفاً» and the hand movement carry no key of the press: a retry after a lost answer writes the expense and the wallet movement twice

**The rule the system must follow**

Every door that moves money out knows its press; and a figure is subtracted from a profit only in the currency it was measured in.

**Code change**

- A-078: a `useRef(crypto.randomUUID())` key in the two dialogs («سجّل مصروفاً», the hand movement); the doors store it — or, with no migration, apply the draws door's twin check (same wallet, amount, title, user, last 30 seconds, under `FOR UPDATE` on the wallet).
- A-075: as planned under RV1921 — a currency and an equivalent on `Expense`; the profit reads the equivalent (per D-31).

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`finance/an-expense-sent-twice-is-one-expense.test.ts`](proofs/finance/an-expense-sent-twice-is-one-expense.test.ts.md) — A-078

To write with the fix:

- The proof file must pass (an expense sent twice is one expense); the same for the hand movement.
- «an expense paid from a USD wallet in a JOD store is subtracted at its equivalent».

**What could break**

- The migration is hand-written, applied with `prisma db execute`, recorded with `prisma migrate resolve --applied` (AGENTS.md); never a reset.
- Profit figures of stores that paid expenses from a foreign-currency wallet change once.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/lib/wallets.test.ts`
- `src/lib/every-money-writer-is-known.test.ts`

464 existing test files import or read the 5 source files this step names; the closest:

- `src/app/api/finance/the-profit-door-reads-a-span-of-days.test.ts`
- `src/app/api/finance/the-profit-doors-ask-once-in-the-report-lane.test.ts`
- `src/components/screens/finance/a-control-is-drawn-for-the-key-its-door-asks.test.tsx`
- `src/components/screens/finance/the-real-date-and-the-eye.test.tsx`
- `src/components/screens/finance/the-wallet-dialog-records-a-real-expense.test.tsx`
- `src/components/screens/finance/the-wallet-reversal-says-a-transfer-goes-whole.test.tsx`
- `src/lib/an-empty-list-offers-the-first-step.test.tsx`
- `src/components/screens/the-busiest-screens-keep-the-main-action-and-fold-the-rest.test.tsx`
- `src/components/screens/the-money-screens-fit-a-phone.test.tsx`
- `src/app/api/finance/an-expense-belongs-to-its-store.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-075](findings/finance.md#a-075) · [A-078](findings/finance.md#a-078). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-38: An expense is written once, in its own currency

Closes A-075, A-078 of docs/audit/2026-12-oms-audit/01-findings.md (step F-38 of 02-fix-plan.md).

**What must work**
- A retry after a lost answer does not write the expense and the wallet movement twice.
- An expense paid from a wallet of another currency does not reduce the store's profit as if it were the store's currency.

**Tests** (each fails before the change and passes after it)
- the audit's proof `finance/an-expense-sent-twice-is-one-expense.test.ts`, copied into src/ beside the code it tests
- The proof file must pass (an expense sent twice is one expense); the same for the hand movement.
- «an expense paid from a USD wallet in a JOD store is subtracted at its equivalent».
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- A legitimate second identical expense within the window needs a clear sentence (the draws door has one).
- Existing expenses with no currency: treated as the store's, as today.
- The exchange rate of the day is missing.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- a money figure is on this step's path: the owner's written yes is quoted in the PR, and the PR shows the figure before and after on one example
- a migration, if this step writes one, is additive, hand-written, with a rollback file; it stops at the coordinator before it is applied anywhere
- open questions of 03-decisions-for-ahmad.md answered first: D-31
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-39"></a>
### F-39 — A partial delivery counts what the customer kept

| | |
|---|---|
| Closes | [A-079](findings/finance.md#a-079) (متوسط) |
| Risk | high — every revenue figure of the reports moves down by the refused pieces |
| Migration | no |
| Money | YES (report arithmetic; fixed blocker — the owner's yes first) |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | [D-32](03-decisions-for-ahmad.md#d-32) |
| After | no earlier step |

**Findings closed**

- [A-079](findings/finance.md#a-079) — متوسط — «الأرباح» count a partial delivery at the order's whole price and whole cost until a courier statement writes the money

**The rule the system must follow**

The revenue of a delivered order is what the customer kept: from the moment a partial delivery is recorded, not from the courier's statement.

**Code change**

- One helper `src/lib/delivered-revenue.ts › revenueOf(order)`: `collectedAmount` when set; else for `PARTIALLY_DELIVERED` the delivered lines' value + add-ons + fee (reuse `expectedAmountFor` of `settlement.ts`) and cost × the delivered share; else `totalAmount`.
- Its readers: `analytics.ts`, `analytics-answer.ts` (RV2660 already asks for one reader), `v1/command-orders.ts`, `v1/command-money.ts`.

**Tests that must fail before and pass after**

Scripts and outputs of the audit to run again on the branch (local copy only):

- [`runtime/golden-path`](proofs/runtime/golden-path.md) — A-079

To write with the fix:

- `analytics` test «a partial delivery counts what was taken, price and cost».
- The repository's golden-path script prints no «خلل» at its step 13 (`proofs/runtime/golden-path.md`).

**What could break**

- Every revenue figure of the reports and of the two command doors moves down by the refused pieces of unsettled partials — a money figure changes.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/lib/the-settlement-invariants.test.ts`
- `src/lib/every-money-writer-is-known.test.ts`
- `src/lib/analytics-window.test.ts`
- `src/app/api/analytics/money-needs-the-grant.test.ts`

51 existing test files import or read the 6 source files this step names; the closest:

- `src/lib/v1/the-command-door.test.ts`
- `src/lib/every-delivery-door-records-a-short-shelf.test.ts`
- `src/app/api/analytics/the-board-answer-is-computed-once-in-the-lane.test.ts`
- `src/lib/a-delivery-leaves-from-its-warehouse.test.ts`
- `src/lib/delivery-undo.test.ts`
- `src/lib/a-return-counts-every-piece.test.ts`
- `src/lib/all-means-all.test.ts`
- `src/lib/analytics-cost-allocation.test.ts`
- `src/lib/analytics-view-becomes-reports-view.test.ts`
- `src/lib/customer-score.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-079](findings/finance.md#a-079). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-39: A partial delivery counts what the customer kept

Closes A-079 of docs/audit/2026-12-oms-audit/01-findings.md (step F-39 of 02-fix-plan.md).

**What must work**
- «الأرباح» count a partial delivery at the value of the delivered pieces from the day it is recorded.
- The figure equals what the courier statement later writes.

**Tests** (each fails before the change and passes after it)
- `analytics` test «a partial delivery counts what was taken, price and cost».
- The repository's golden-path script prints no «خلل» at its step 13 (`proofs/runtime/golden-path.md`).
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- A partial delivery later settled at another amount (`collectedAmount` wins).
- Add-ons and the delivery fee of a partial.
- A partial earns no commission (`commission.ts:180-191`, a written decision) — unchanged.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- a money figure is on this step's path: the owner's written yes is quoted in the PR, and the PR shows the figure before and after on one example
- open questions of 03-decisions-for-ahmad.md answered first: D-32
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-40"></a>
### F-40 — The intake doors' plumbing: keys, order numbers, the limiter, the worker, the stamps

| | |
|---|---|
| Closes | [A-091](findings/intake.md#a-091) (متوسط) · [A-093](findings/intake.md#a-093) (متوسط) · [A-094](findings/intake.md#a-094) (متوسط) · [A-095](findings/intake.md#a-095) (متوسط) · [A-096](findings/intake.md#a-096) (منخفض) |
| Risk | medium — two of the five parts are on the order-creation path |
| Migration | no (the idempotency row already has `status`, `response`, `createdAt`) |
| Money | no |
| Stock | no |
| Customer data | no |
| Order creation | YES for A-091 and A-095 (fixed blocker — each in its own PR with the owner's yes; the other three parts are not on that path) |
| Published contract | no (the published answers do not change) |
| Owner first | [D-33](03-decisions-for-ahmad.md#d-33) (A-091) · [D-34](03-decisions-for-ahmad.md#d-34) (A-095) · [C-3](03-decisions-for-ahmad.md#c-3) |
| After | no earlier step |

**Findings closed**

- [A-091](findings/intake.md#a-091) — متوسط — `Idempotency-Key` at `/api/v1`: a retry after the answer could not be stored makes a second order; a claim left by a stopped process blocks its key for ever
- [A-093](findings/intake.md#a-093) — متوسط — when the server cannot read the visitor's address, all visitors of the public order doors are ONE visitor: ten orders in ten minutes for everybody
- [A-094](findings/intake.md#a-094) — متوسط — one hanging app endpoint holds the only worker loop: every other job waits behind «deliver-app-events»
- [A-095](findings/intake.md#a-095) — متوسط — a collision on the order number is retried inside the transaction Postgres has already aborted — systems door, Telegram door, AI intake
- [A-096](findings/intake.md#a-096) — منخفض — a WhatsApp message delivered late moves the conversation's «last message» and the 24-hour window backwards

**The rule the system must follow**

«Order committed» and «answer stored» are one fact; a collision on the order number is retried outside the transaction Postgres already aborted; per-address limits apply only to a known address; another party's slowness is paid only by its own deliveries; a late message never moves a conversation backwards.

**Code change**

- A-091: store the answer in the order's own transaction (`createSystemOrder` / `createPublicOrder` take `{ companyId, key }` and write `status: 201, response` inside `tx`), or at least never release once the work has returned; then a `status: 0` row older than a few minutes (D-33) is a request that never committed and `claimIdempotency` may take it over instead of answering 409.
- A-095: as RV2320 records — move the retry loop outside the transaction at each door (the systems door, the Telegram door, the AI intake; the same loop is at `orders/route.ts:661`, `winback-creator.ts:415`, `order-migration.ts:329`, `replacement-order.ts:404,548`).
- A-093: the three public order routes take the shape of `lp-view/route.ts:55-58` — a per-page ceiling sized for real traffic when the address is unknown; `boot-alarms.ts` names a missing `TRUST_PROXY`.
- A-094: `deliver-app-events.ts` — a time budget per run (stop taking rows after about 20 seconds; the rest stay PENDING), and after a timeout for one `url` (N = 1 with these numbers, below) skip its remaining rows in that run; `deliver-conversions.ts` has the same serial shape. `deliverOne`, the envelope, the headers and the backoff do not change. The skip must reach the READ, not only the loop: `dueDeliveries` hands back the 50 oldest due rows of every install together (`src/lib/apps/events.ts:422-428`), so with the budget alone a hung endpoint's rows keep filling that window and are tried about two a minute instead of today's six — the healthy apps, the replies system among them, would wait about three times longer than they do now. So a `url` trips at its FIRST timeout — a timeout is 10 seconds (`src/lib/apps/events.ts:376`), and two of them are the whole budget — and the run then reads again for the others with that `url` left out (`url: { notIn: … }`): nothing is written for the rows left out, and they are met again by the next run, one timeout a run. The due read then selects `url` beside `id`, and the job tells a timeout by the time the call took: `deliverOne` still answers yes or no. Pushing them back instead (one `updateMany` where `url` is the tripped one, `status` is `PENDING` and the row is due; a short fixed push, attempts and the backoff table untouched) also keeps the others moving, but rewrites every due row of that endpoint on every run.
- A-096: write `lastInboundAt` / `lastMessageAt` / the preview only when `ts` is newer than the stored value.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`intake/a-retry-with-the-same-key-never-makes-a-second-order.test.ts`](proofs/intake/a-retry-with-the-same-key-never-makes-a-second-order.test.ts.md) — A-091
- [`intake/eleven-visitors-are-not-one-visitor-when-no-address-is-known.test.ts`](proofs/intake/eleven-visitors-are-not-one-visitor-when-no-address-is-known.test.ts.md) — A-093

Scripts and outputs of the audit to run again on the branch (local copy only):

- [`verify/verify4-pure.test.ts`](proofs/verify/verify4-pure.test.ts.md) — A-094 · A-096
- [`verify/verify4-inbound-order.test.ts`](proofs/verify/verify4-inbound-order.test.ts.md) — A-096

To write with the fix:

- The two proof files must pass (a retry with the same key never makes a second order; eleven visitors are not one visitor).
- «a stale claim is taken over»; «a number collision at each door ends in one order»; a job test — fifty due rows to a server that never answers, the run ends inside the budget and leaves the rest PENDING; a second one — forty due rows of an endpoint that hangs stand ahead of one row of a healthy app, and the healthy row is delivered in the same run; «two inbound messages processed in reverse time order leave the newer stamps».

**What could break**

- A-091 and A-095 touch order creation: each goes alone, with the owner's yes, and the creation tests of every door must stay green unedited.
- A wider ceiling for the unknown-address case is weaker against a flood — the five-minute slot per phone and the honeypot stay.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/lib/v1/one-key-is-one-order.test.ts`
- `src/lib/rate-limit.test.ts`
- `src/lib/apps/events.test.ts`
- `src/lib/apps/events-sites.test.ts`

208 existing test files import or read the 16 source files this step names; the closest:

- `src/lib/v1/the-five-doors.test.ts`
- `src/lib/every-public-door-asks-what-the-shop-asks.test.ts`
- `src/lib/v1/a-landing-key-sees-one-country.test.ts`
- `src/lib/v1/a-landing-key-sees-one-store.test.ts`
- `src/lib/v1/a-landing-order-carries-its-ad.test.ts`
- `src/lib/v1/a-landing-order-picks-each-piece.test.ts`
- `src/lib/v1/a-pages-order-names-its-sender.test.ts`
- `src/lib/v1/the-landing-door.test.ts`
- `src/lib/an-order-is-costed-from-one-place.test.ts`
- `src/lib/v1/a-replies-key-sees-one-store.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-091](findings/intake.md#a-091) · [A-093](findings/intake.md#a-093) · [A-094](findings/intake.md#a-094) · [A-095](findings/intake.md#a-095) · [A-096](findings/intake.md#a-096). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-40: The intake doors' plumbing: keys, order numbers, the limiter, the worker, the stamps

Closes A-091, A-093, A-094, A-095, A-096 of docs/audit/2026-12-oms-audit/01-findings.md (step F-40 of 02-fix-plan.md).

**What must work**
- A retry with the same `Idempotency-Key` after the answer could not be stored returns the first order; a claim left by a stopped process stops blocking after the agreed time.
- A collision on the order number ends in one order with the next number at every door, not in an error.
- With the visitor's address unknown, the public order doors do not treat all visitors as one.
- One hanging app endpoint does not hold every other job.
- A WhatsApp message delivered late does not move «last message» or the 24-hour window backwards.

**Tests** (each fails before the change and passes after it)
- the audit's proof `intake/a-retry-with-the-same-key-never-makes-a-second-order.test.ts`, copied into src/ beside the code it tests
- the audit's proof `intake/eleven-visitors-are-not-one-visitor-when-no-address-is-known.test.ts`, copied into src/ beside the code it tests
- The two proof files must pass (a retry with the same key never makes a second order; eleven visitors are not one visitor).
- «a stale claim is taken over»; «a number collision at each door ends in one order»; a job test — fifty due rows to a server that never answers, the run ends inside the budget and leaves the rest PENDING; a second one — forty due rows of an endpoint that hangs stand ahead of one row of a healthy app, and the healthy row is delivered in the same run; «two inbound messages processed in reverse time order leave the newer stamps».
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- The process is killed between the commit and the answer.
- Two retries at the same moment.
- `TRUST_PROXY` set and unset.
- The delivery order of app events is not promised by `contracts/oms-app-events.v1/`.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- order creation is on this step's path: the owner's written yes is quoted in the PR before review
- open questions of 03-decisions-for-ahmad.md answered first: D-33, D-34, C-3
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-41"></a>
### F-41 — An order keeps the campaign that brought it

| | |
|---|---|
| Closes | [A-098](findings/storefront.md#a-098) (متوسط) |
| Risk | low — attribution only |
| Migration | no |
| Money | no |
| Stock | no |
| Customer data | no |
| Order creation | no (only the `campaignId` of new orders is set, through the existing `resolveCampaign`) |
| Published contract | no |
| Owner first | nothing — it can start now |
| After | no earlier step |
| Whose paths | storefront (`src/components/storefront/**`, `src/components/landing/**` — done on the storefront branch or with its agreement) |

**Findings closed**

- [A-098](findings/storefront.md#a-098) — متوسط — An order loses its campaign whenever it is not sent from the very address the ad opened

**The rule the system must follow**

The campaign code is remembered when it is first seen, not when an order is sent.

**Code change**

- Move `campaignCode` to a shared module (for example `src/lib/campaign-code.ts`); call it once on mount from the public shell (`StorefrontShell` client piece / `BrowserVisit`); add `campaign: campaignCode()` to `CheckoutForm.tsx:107`.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`storefront/a-cart-order-carries-the-campaign-that-brought-it.test.tsx`](proofs/storefront/a-cart-order-carries-the-campaign-that-brought-it.test.tsx.md) — A-098
- [`storefront/an-order-one-page-after-the-ad-still-carries-its-campaign.test.tsx`](proofs/storefront/an-order-one-page-after-the-ad-still-carries-its-campaign.test.tsx.md) — A-098

To write with the fix:

- The two proof files must pass.

**What could break**

- Campaign reports gain the orders that were unattributed — their numbers rise.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/components/storefront/the-store-reports-its-sale.test.tsx`

39 existing test files import or read the 5 source files this step names; the closest:

- `src/app/s/shop-and-cart.test.tsx`
- `src/lib/shop-budget.test.ts`
- `src/components/landing/one-after-order-card-for-every-door.test.tsx`
- `src/components/landing/the-form-follows-the-stores-checkout.test.tsx`
- `src/lib/every-public-door-asks-what-the-shop-asks.test.ts`
- `src/components/landing/a-suggestion-says-what-it-is.test.tsx`
- `src/components/landing/after-the-order-is-the-sellers.test.tsx`
- `src/components/landing/order-form-anchor.test.ts`
- `src/components/landing/the-bar-leaves-after-the-order.test.tsx`
- `src/components/landing/the-form-says-when-an-order-starts.test.tsx`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-098](findings/storefront.md#a-098). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-41: An order keeps the campaign that brought it

Closes A-098 of docs/audit/2026-12-oms-audit/01-findings.md (step F-41 of 02-fix-plan.md).

**What must work**
- An order sent one page after the ad's landing address still carries its campaign.
- A cart order carries the campaign that brought the visitor.

**Tests** (each fails before the change and passes after it)
- the audit's proof `storefront/a-cart-order-carries-the-campaign-that-brought-it.test.tsx`, copied into src/ beside the code it tests
- the audit's proof `storefront/an-order-one-page-after-the-ad-still-carries-its-campaign.test.tsx`, copied into src/ beside the code it tests
- The two proof files must pass.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- A second ad click with another code (the newer wins or the first — say which in the PR; today's rule on the landing address is kept).
- A visit with no code.
- Private browsing (no storage): the order is taken without a campaign, as today.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- paths of the storefront overhaul are changed only on its branch or with its owner's agreement, quoted in the PR
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-42"></a>
### F-42 — The cart names the line that is gone, and the shelf shows the door's price

| | |
|---|---|
| Closes | [A-100](findings/storefront.md#a-100) (متوسط) · [A-107](findings/storefront.md#a-107) (منخفض) |
| Risk | low |
| Migration | no |
| Money | a displayed figure only (a price shown on the shelf changes — flag it in the PR; what the door charges does not change) |
| Stock | no |
| Customer data | no |
| Order creation | no (the order door keeps refusing) |
| Published contract | no |
| Owner first | [D-35](03-decisions-for-ahmad.md#d-35) |
| After | no earlier step |
| Whose paths | storefront (`src/components/storefront/**`, `src/app/s/**` and the store libraries — done on the storefront branch or with its agreement) |

**Findings closed**

- [A-100](findings/storefront.md#a-100) — متوسط — One withdrawn product (or one ended offer) locks the whole cart, and the page cannot say which line
- [A-107](findings/storefront.md#a-107) — منخفض — The shelf's «من …» price ignores the offer's discount, so it differs from what the door charges

**The rule the system must follow**

A refusal about one line names that line; and a price shown is the price the door charges.

**Code change**

- A-100: `resolvePublicLines` returns `gone: [{ productId, offerId }]`; `quote/route.ts:170-173` passes it; `useCart` keeps each line's name from the moment it was added and marks the gone one; `CartView` draws «لم يعد متاحاً — إزالة» and prices the rest (dropping it by itself is D-35).
- A-107: select `discount` on the shelf and compute through the same helper as `offers.ts:907-912`.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`storefront/one-withdrawn-product-does-not-lock-the-whole-cart.test.tsx`](proofs/storefront/one-withdrawn-product-does-not-lock-the-whole-cart.test.tsx.md) — A-100
- [`storefront/the-shelf-price-is-the-price-the-door-charges.test.ts`](proofs/storefront/the-shelf-price-is-the-price-the-door-charges.test.ts.md) — A-107

To write with the fix:

- The two proof files must pass.

**What could break**

- A price printed on the public shelf changes where an offer has a discount.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/components/storefront/the-cart-checkout-asks-what-the-shop-asks.test.tsx`

107 existing test files import or read the 6 source files this step names; the closest:

- `src/app/api/public/stores/[store]/quote/quote-discount.test.ts`
- `src/app/s/shop-and-cart.test.tsx`
- `src/lib/v1/a-landing-key-sees-one-country.test.ts`
- `src/lib/v1/a-landing-key-sees-one-store.test.ts`
- `src/lib/v1/a-landing-order-carries-its-ad.test.ts`
- `src/lib/v1/a-landing-order-picks-each-piece.test.ts`
- `src/lib/v1/a-pages-order-names-its-sender.test.ts`
- `src/lib/v1/the-landing-door.test.ts`
- `src/lib/every-public-door-asks-what-the-shop-asks.test.ts`
- `src/lib/a-product-with-variants.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-100](findings/storefront.md#a-100) · [A-107](findings/storefront.md#a-107). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-42: The cart names the line that is gone, and the shelf shows the door's price

Closes A-100, A-107 of docs/audit/2026-12-oms-audit/01-findings.md (step F-42 of 02-fix-plan.md).

**What must work**
- One withdrawn product, or one ended offer, does not lock the whole cart: the page says which line and prices the rest.
- The shelf's «من …» price equals what the door charges for that offer.

**Tests** (each fails before the change and passes after it)
- the audit's proof `storefront/one-withdrawn-product-does-not-lock-the-whole-cart.test.tsx`, copied into src/ beside the code it tests
- the audit's proof `storefront/the-shelf-price-is-the-price-the-door-charges.test.ts`, copied into src/ beside the code it tests
- The two proof files must pass.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- Every line of the cart is gone.
- An offer that ends while the cart is open.
- A discount of zero.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- open questions of 03-decisions-for-ahmad.md answered first: D-35
- paths of the storefront overhaul are changed only on its branch or with its owner's agreement, quoted in the PR
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-43"></a>
### F-43 — Staff screens of the store: a question before a stop, and nothing typed is lost

| | |
|---|---|
| Closes | [A-101](findings/storefront.md#a-101) (متوسط) · [A-102](findings/storefront.md#a-102) (متوسط) · [A-103](findings/storefront.md#a-103) (متوسط) · [A-121](findings/admin.md#a-121) (متوسط) · [A-108](findings/storefront.md#a-108) (منخفض) |
| Risk | low |
| Migration | no |
| Money | no |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | [D-36](03-decisions-for-ahmad.md#d-36) (A-103) · [D-37](03-decisions-for-ahmad.md#d-37) (A-121) |
| After | no earlier step |
| Whose paths | storefront for A-101, A-102, A-103, A-108 (the `/store/*` screens and `src/components/landing-editor/**` — done on the storefront branch or with its agreement); A-121 (`GeoSettingsScreen`) is not |

**Findings closed**

- [A-101](findings/storefront.md#a-101) — متوسط — «إلغاء النشر» on the page's own screen takes a live page down with one press and no question
- [A-102](findings/storefront.md#a-102) — متوسط — The editor calls text typed during a save «saved», and it has no guard on leaving
- [A-103](findings/storefront.md#a-103) — متوسط — Changing the slug of a published page kills the old address, and the screen only says «تم الحفظ»
- [A-121](findings/admin.md#a-121) — متوسط — «إيقاف مؤقت» on a store acts on one press, with no question and no word: the shop's public page and the Zaki Pages order door go down
- [A-108](findings/storefront.md#a-108) — منخفض — The landing-pages list shows the newest 100 pages of a store and says nothing about the rest

**The rule the system must follow**

An action that stops something for customers asks first and says what it stops; «saved» compares content, not a flag; a change that breaks a live address is said where it is made; a list says when it is cut.

**Code change**

- A-101: `LandingPageDetailScreen.tsx:148` — `if (!(await confirm(publishQuestion(!lp.isPublished, <public address>, false)))) return;`.
- A-102: in `saveDraft`, `publishEdits` and `togglePublish` remember the payload string that was sent and after the answer `setDirty(contentPayload() !== sent)` (latest state through a ref); a `beforeunload` listener while `dirty` and a question before `router.push` at `:680`.
- A-103: the PATCH answer carries `redirectSuggested: true`; `LandingPageDetailScreen.save()` draws a sentence with the link to «المسارات» and asks before saving a slug change on a published page (a 302 by itself is D-36).
- A-108: read `pagination` and page the list.
- A-121: `GeoSettingsScreen` wraps the pause in the shell's `confirm()` with a sentence naming what goes down (the shop's public page and the Zaki Pages order door); activation needs no question; a success toast for both directions. Which other one-press actions ask is D-37.

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`storefront/the-page-screen-asks-before-taking-a-live-page-down.test.tsx`](proofs/storefront/the-page-screen-asks-before-taking-a-live-page-down.test.tsx.md) — A-101
- [`storefront/what-is-typed-during-a-save-is-still-unsaved.test.tsx`](proofs/storefront/what-is-typed-during-a-save-is-still-unsaved.test.tsx.md) — A-102

To write with the fix:

- The two proof files must pass (the page screen asks before taking a live page down; what is typed during a save is still unsaved).
- «leaving the editor with unsaved text asks»; «a save with a changed slug shows the sentence»; a screen test with `total: 101`; «pausing a store asks before it writes» and «declining writes nothing».

**What could break**

- One more question on three presses.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/components/landing-editor/editor-panes.test.tsx`

98 existing test files import or read the 13 source files this step names; the closest:

- `src/app/api/landing-pages/[id]/route.test.ts`
- `src/lib/one-place.test.ts`
- `src/lib/v1/a-landing-key-sees-one-country.test.ts`
- `src/lib/v1/a-landing-key-sees-one-store.test.ts`
- `src/app/api/landing-pages/design-create.test.ts`
- `src/app/api/landing-pages/only-the-press-switches-the-store.test.ts`
- `src/app/api/landing-pages/public-address.test.ts`
- `src/app/api/landing-pages/structure-create.test.ts`
- `src/lib/landing-publish.test.ts`
- `src/components/screens/the-geo-screen-deletes-what-is-empty.test.tsx`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-101](findings/storefront.md#a-101) · [A-102](findings/storefront.md#a-102) · [A-103](findings/storefront.md#a-103) · [A-121](findings/admin.md#a-121) · [A-108](findings/storefront.md#a-108). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-43: Staff screens of the store: a question before a stop, and nothing typed is lost

Closes A-101, A-102, A-103, A-121, A-108 of docs/audit/2026-12-oms-audit/01-findings.md (step F-43 of 02-fix-plan.md).

**What must work**
- «إلغاء النشر» on the page's own screen asks before a live page goes down.
- Text typed during a save is still «غير محفوظ», and leaving the editor asks.
- A slug change of a published page says the old address dies and points to «المسارات».
- The landing-pages list reaches every page of the store.
- «إيقاف مؤقت» on a store asks first and says what it stops.

**Tests** (each fails before the change and passes after it)
- the audit's proof `storefront/the-page-screen-asks-before-taking-a-live-page-down.test.tsx`, copied into src/ beside the code it tests
- the audit's proof `storefront/what-is-typed-during-a-save-is-still-unsaved.test.tsx`, copied into src/ beside the code it tests
- The two proof files must pass (the page screen asks before taking a live page down; what is typed during a save is still unsaved).
- «leaving the editor with unsaved text asks»; «a save with a changed slug shows the sentence»; a screen test with `total: 101`; «pausing a store asks before it writes» and «declining writes nothing».
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- Publishing (the other direction) keeps its present question.
- A save that fails.
- A store with exactly 100 pages.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- open questions of 03-decisions-for-ahmad.md answered first: D-36, D-37
- paths of the storefront overhaul are changed only on its branch or with its owner's agreement, quoted in the PR
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-44"></a>
### F-44 — Public images and the cached landing page

| | |
|---|---|
| Closes | [A-105](findings/storefront.md#a-105) (متوسط) · [A-106](findings/storefront.md#a-106) (منخفض) |
| Risk | low |
| Migration | no |
| Money | no |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | nothing — it can start now |
| After | no earlier step |
| Whose paths | storefront (the public image route and the landing cache belong to the store and landing libraries — done on the storefront branch or with its agreement) |

**Findings closed**

- [A-105](findings/storefront.md#a-105) — متوسط — Public images are resized on every request: no stored variant, no ETag, no limit
- [A-106](findings/storefront.md#a-106) — منخفض — The cached landing page can stay stale for longer than «a minute», and some changes never refresh it

**The rule the system must follow**

A public image is resized once and then served from its stored variant; a cached page is refreshed by every change that alters it.

**Code change**

- A-105: store the variant beside the original (`<file>.w<width>.webp`) on first render and read it first; add `ETag` and answer 304; limit the RENDER on a miss only — never the read of a stored variant — and in the shape of `src/app/api/public/lp-view/route.ts:55-58` (per address when the address is known; when it is not, a looser ceiling per file and one for the whole route, so that a sweep over every file at once does not hold the processor). Over the limit the route serves the original, as it already does when a resize fails or the width is not on its list (`src/app/api/public/media/[...parts]/route.ts:60-67`) — never an empty picture. The widths are a fixed four (`src/lib/responsive-image.ts:39`, checked at `route.ts:69-70`), so a file is rendered at most four times in its life and the disk grows by at most four variants a file. Behind no trusted proxy every visitor is one address (`src/lib/rate-limit.ts:201-202`, finding A-093): a plain per-address limit on this route would blank a shop's pictures for everybody in a busy hour.
- A-106: call `refreshLandingPages({ productId, companyId })` from the two reviews routes and from the pixel settings save; for offer endings refresh from whatever already watches `endsAt`, or let the form read offer availability itself; correct the comment that says «a minute».

**Tests that must fail before and pass after**

To write with the fix:

- A route test: the second request does not call the resizer; an `If-None-Match` request answers 304; a render over the limit serves the original while a stored variant is still served to everybody.
- Route tests that the refresher is called by the reviews routes and the pixel save.

**What could break**

- Disk use grows by the stored variants.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/lib/rate-limit.test.ts`

70 existing test files import or read the 6 source files this step names; the closest:

- `src/lib/the-cached-page-stays-behind-the-switch.test.ts`
- `src/lib/the-offer-after-the-order.test.ts`
- `src/app/api/landing-pages/[id]/route.test.ts`
- `src/app/api/products/one-rule-one-count.test.ts`
- `src/app/api/products/the-list-and-the-page-say-the-fixed-cost.test.ts`
- `src/lib/responsive-image.test.ts`
- `src/lib/v1/a-bot-amend-keeps-the-rescue-offer.test.ts`
- `src/lib/v1/a-hidden-offer-is-named-never-matched.test.ts`
- `src/lib/v1/a-landing-key-sees-one-country.test.ts`
- `src/lib/v1/a-landing-key-sees-one-store.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-105](findings/storefront.md#a-105) · [A-106](findings/storefront.md#a-106). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-44: Public images and the cached landing page

Closes A-105, A-106 of docs/audit/2026-12-oms-audit/01-findings.md (step F-44 of 02-fix-plan.md).

**What must work**
- A public image is resized once per width; repeat requests are served from the stored variant or answered 304.
- A published review, a changed pixel and an ended offer reach the cached landing page.

**Tests** (each fails before the change and passes after it)
- A route test: the second request does not call the resizer; an `If-None-Match` request answers 304; a render over the limit serves the original while a stored variant is still served to everybody.
- Route tests that the refresher is called by the reviews routes and the pixel save.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- The original is replaced (the variants are dropped or renamed).
- A width outside the allowed list.
- A busy hour behind no trusted proxy (every visitor is one address): the stored pictures are still served to everybody.
- The disk is full: the image is served unstored.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- paths of the storefront overhaul are changed only on its branch or with its owner's agreement, quoted in the PR
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-45"></a>
### F-45 — Jobs: «ran today» means «succeeded today»

| | |
|---|---|
| Closes | [A-117](findings/admin.md#a-117) (متوسط) · [A-118](findings/admin.md#a-118) (متوسط) |
| Risk | low to medium — a failing job now retries |
| Migration | no |
| Money | indirectly (the commission run is a clock job) |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | [D-38](03-decisions-for-ahmad.md#d-38) |
| After | no earlier step |

**Findings closed**

- [A-117](findings/admin.md#a-117) — متوسط — A job with a clock time that fails, or is killed mid-run by a deploy, is not tried again until the same hour tomorrow
- [A-118](findings/admin.md#a-118) — متوسط — The morning reminder of postponed orders goes silent once a store holds 200 old postponed orders

**The rule the system must follow**

«Ran today» means «succeeded today»; and a reminder reads what is newly due, all of it.

**Code change**

- A-117: `tick` passes the last SUCCEEDED start to `isDue` for clock jobs (the watchdog already reads it that way), keeping `retryAfter` and parking as the brakes; `propose-penalties` reads from its last success, not a fixed yesterday.
- A-118: the postponed reminder — bound below (`postponedUntil >= now − N days`), `orderBy: { postponedUntil: 'desc' }`, page until short; write the date with the store's timezone (`dayIn`).

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`admin/a-nightly-job-that-failed-is-tried-again-the-same-night.test.ts`](proofs/admin/a-nightly-job-that-failed-is-tried-again-the-same-night.test.ts.md) — A-117
- [`admin/a-postponed-order-due-today-is-announced-behind-200-old-ones.test.ts`](proofs/admin/a-postponed-order-due-today-is-announced-behind-200-old-ones.test.ts.md) — A-118

To write with the fix:

- The two proof files must pass.

**What could break**

- Alert noise from a job that keeps failing.
- The nightly backup and the commission run are clock jobs: they gain the retry.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/lib/jobs/schedule.test.ts`
- `src/lib/jobs/two-workers-one-job.test.ts`
- `src/lib/jobs/notification-jobs.test.ts`

11 existing test files import or read the 5 source files this step names:

- `src/lib/jobs/watchdog.test.ts`
- `src/lib/jobs/a-lost-parcel-raises-the-alert.test.ts`
- `src/lib/jobs/alerts.test.ts`
- `src/lib/jobs/basha-statuses-come-from-the-api.test.ts`
- `src/lib/jobs/runner.test.ts`
- `src/lib/jobs/the-night-spend-pull.test.ts`
- `src/lib/jobs/the-poll-trial-and-the-outage-reason.test.ts`
- `src/lib/jobs/tick.test.ts`
- `src/lib/backup.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-117](findings/admin.md#a-117) · [A-118](findings/admin.md#a-118). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-45: Jobs: «ran today» means «succeeded today»

Closes A-117, A-118 of docs/audit/2026-12-oms-audit/01-findings.md (step F-45 of 02-fix-plan.md).

**What must work**
- A clock job that failed, or was killed mid-run by a deploy, is tried again the same day, with the existing backoff and parking.
- The morning reminder of postponed orders still speaks once a store holds 200 old postponed orders.

**Tests** (each fails before the change and passes after it)
- the audit's proof `admin/a-nightly-job-that-failed-is-tried-again-the-same-night.test.ts`, copied into src/ beside the code it tests
- the audit's proof `admin/a-postponed-order-due-today-is-announced-behind-200-old-ones.test.ts`, copied into src/ beside the code it tests
- The two proof files must pass.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- A job that fails all day: it retries with backoff up to 12 times, then parks (the number is D-38).
- Two workers at once.
- A job that succeeded at its hour is not run again.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- open questions of 03-decisions-for-ahmad.md answered first: D-38
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-46"></a>
### F-46 — Settings carry a version

| | |
|---|---|
| Closes | [A-119](findings/admin.md#a-119) (متوسط) · [A-122](findings/admin.md#a-122) (منخفض) |
| Risk | medium — a new refusal the screens must explain |
| Migration | no |
| Money | no |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | [D-39](03-decisions-for-ahmad.md#d-39) |
| After | F-09 |
| Whose paths | storefront for the landing editor and the store's look (`PATCH /api/store/theme`, `PUT /api/store/design`, `src/components/landing-editor/**` — done on the storefront branch or with its agreement); the settings cards are not |

**Findings closed**

- [A-119](findings/admin.md#a-119) — متوسط — Settings cards, a landing page and the store's look save the whole object with no version: two people — or two windows — silently undo each other
- [A-122](findings/admin.md#a-122) — منخفض — «البلدان والمتاجر»: a refused «المنطقة الزمنية» / «بادئة البلد» stays in its box as if saved, and two quick presses on «أيام العطلة» lose the first

**The rule the system must follow**

Every settings document carries a version the save must match; and a field shows the server's value unless it is being typed.

**Code change**

- A-119, settings cards: move the keys saved whole by `src/app/api/settings/{messages,performance,post-order-offer,queue-modes,game-numbers,ai}/route.ts` onto `src/lib/versioned-settings.ts` (today only `confirmation-center` and `confirmation-rule` use it) — GET returns `version`, PUT sends it, 409 on a mismatch; the cards (`MessageTemplatesCard.tsx`, `PerformanceSettingsCard.tsx`, `AiSettingsScreen.tsx`) show the refusal and offer a reload that keeps the draft; the first save after the deploy has no version and is accepted once.
- A-119, landing page: the guard already exists on the server (`src/app/api/landing-pages/[id]/content/route.ts:81`, `base`; `:180-189` → 409 `PAGE_CHANGED`) and the editor never uses it — send the GET's `base` in `contentPayload()` (`LandingPageEditorScreen.tsx:480-481`) and handle the 409 (RV413 ب).
- A-119, store look: the same fingerprint on `PATCH /api/store/theme` (`src/app/api/store/theme/route.ts:101`), `PUT /api/store/design` (`src/app/api/store/design/route.ts:136-138`) and the menus door.
- A-122: «البلدان والمتاجر» — `TextField` like `TimeField` (await the result, reset on false); the weekend buttons are disabled while a PATCH is in flight.

**Tests that must fail before and pass after**

To write with the fix:

- Per card: a stale version → 409 and nothing written; one screen test per editor (two saves, the second refused).
- Two component tests for «البلدان والمتاجر» (a refused value leaves its box; two quick presses on «أيام العطلة» both count).

**What could break**

- A save that used to win is refused when the document moved; each screen needs its sentence.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/lib/landing-publish.test.ts`
- `src/app/api/settings/ai/the-choice-is-kept-and-the-address-is-asked-for.test.ts`
- `src/lib/confirmation-center/center-pull.test.ts`

66 existing test files import or read the 11 source files this step names; the closest:

- `src/components/settings/the-sensitive-buttons-ask-their-own-key.test.tsx`
- `src/components/screens/the-ai-screen-is-on-the-kit.test.tsx`
- `src/components/screens/the-geo-screen-deletes-what-is-empty.test.tsx`
- `src/lib/a-review-is-not-a-slogan.test.ts`
- `src/lib/no-local-copies-of-the-kit.test.ts`
- `src/app/api/landing-pages/[id]/content/route.test.ts`
- `src/app/api/store/design/route.test.ts`
- `src/app/api/store/menus/route.test.ts`
- `src/app/api/store/theme/route.test.ts`
- `src/components/screens/the-ai-screen-keeps-what-it-shows.test.tsx`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-119](findings/admin.md#a-119) · [A-122](findings/admin.md#a-122). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-46: Settings carry a version

Closes A-119, A-122 of docs/audit/2026-12-oms-audit/01-findings.md (step F-46 of 02-fix-plan.md).

**What must work**
- Two people — or two windows — saving the same settings card, landing page or store look no longer silently undo each other: the second is refused with a sentence and keeps its draft.
- A refused «المنطقة الزمنية» / «بادئة البلد» does not stay in its box as if saved.

**Tests** (each fails before the change and passes after it)
- Per card: a stale version → 409 and nothing written; one screen test per editor (two saves, the second refused).
- Two component tests for «البلدان والمتاجر» (a refused value leaves its box; two quick presses on «أيام العطلة» both count).
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- The first save after the deploy (no version yet).
- A card saved twice by the same person in one window.
- Which cards get the version first is D-39.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- open questions of 03-decisions-for-ahmad.md answered first: D-39
- paths of the storefront overhaul are changed only on its branch or with its owner's agreement, quoted in the PR
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-47"></a>
### F-47 — The audit trail, the permission screens and the apps' addresses

| | |
|---|---|
| Closes | [A-127](findings/security.md#a-127) (متوسط) · [A-128](findings/security.md#a-128) (منخفض) · [A-129](findings/security.md#a-129) (منخفض) · [A-131](findings/security.md#a-131) (منخفض) · [A-132](findings/security.md#a-132) (منخفض) |
| Risk | low to medium |
| Migration | no in the first form of A-127 (yes only if the owner chooses a nullable `audit_logs.companyId`) |
| Money | no |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no (System 7's contract does not change; an app registered on an internal address stops receiving) |
| Owner first | [D-40](03-decisions-for-ahmad.md#d-40) (A-127) · [D-41](03-decisions-for-ahmad.md#d-41) (A-128) · [D-42](03-decisions-for-ahmad.md#d-42) (A-129) · [D-43](03-decisions-for-ahmad.md#d-43) (A-132) |
| After | no earlier step |

**Findings closed**

- [A-127](findings/security.md#a-127) — متوسط — The audit log drops every row of an account that has no company — the platform's super admin: sign-in, sign-out, two-factor, passkey, password reset
- [A-128](findings/security.md#a-128) — منخفض — «موظف جديد» and «تغيير الدور» cannot finish without `roles.view`, and the roles list comes up empty without saying why
- [A-129](findings/security.md#a-129) — منخفض — An app's webhook address is checked for «https://» and nothing else: the worker will post to an address inside the server's own network and show the answer's code
- [A-131](findings/security.md#a-131) — منخفض — Five screens ask a door that always refuses their own reader (403), and say nothing
- [A-132](findings/security.md#a-132) — منخفض — «البلدان والمتاجر» on an employee's card can be narrowed for a manager, and changes nothing: whoever holds `geo.manage` enters every country

**The rule the system must follow**

A sign-in is always in the trail; an action a screen offers opens with the keys that screen asks; a webhook is posted only to a public address; a control that changes nothing says so.

**Code change**

- A-127: `logAudit` resolves a missing company through a `tenantOf`-style lookup (the company the super admin stands in, else the first company) instead of the literal `'platform'`; the 19 call sites pass `user.companyId` as it is. (The other form, a nullable column, is D-40.) `POST /api/users` as the super admin with two companies says its refusal in a sentence instead of a 500.
- A-128 (per D-41): `GET /api/roles` accepts `users.create` / `users.edit` for a short list (id + name), or the catalogue makes the two keys `requires: 'roles.view'`; either way the two dialogs say the reason on a 403.
- A-129: `apps/route.ts › registerSchema` and `events.ts › deliverOne` use `classifyHost` (the public-address rule): loopback, private and metadata addresses are refused; a refused address → FAILED with a clear error (an allow-list is D-42).
- A-131: mount each part of the five screens behind the same key its door asks (`can(user, …)` from the session the shell already holds).
- A-132 (per D-43): `UserGeoAccessSection` reads the employee's effective keys and, for a holder of `geo.manage`, shows a sentence and disables the boxes.

**Tests that must fail before and pass after**

Scripts and outputs of the audit to run again on the branch (local copy only):

- [`runtime/scenario-notes`](proofs/runtime/scenario-notes.md) — A-127
- [`verify/verify4-pure.test.ts`](proofs/verify/verify4-pure.test.ts.md) — A-129
- [`runtime/walk-pass1-problems.txt`](proofs/runtime/walk-pass1-problems.txt.md) — A-131
- [`runtime/sec23.mjs`](proofs/runtime/sec23.mjs.md) — A-132

To write with the fix:

- «a super admin's sign-in leaves an audit row» (a Prisma mock asserting `auditLog.create` gets an existing company id) + a source test «no audit write names the literal 'platform'».
- A component test for the two dialogs on 403; «the registration refuses an IP literal, `localhost`, a one-word name»; a guard test «a screen's own fetches accept one of the screen's keys»; a component test for both kinds of employee.

**What could break**

- «سجل التدقيق» of the first company starts showing the super admin's sign-ins.
- Widening the roles door shows role names to holders of `users.create`; changing `requires` refuses saving the old pair on new roles (`ORPHAN_ACTION`).

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/lib/audit-append-only.test.ts`
- `src/app/api/auth/the-sign-in-doors-do-not-share-a-switch.test.ts`
- `src/lib/apps/events.test.ts`
- `src/lib/apps/events-sites.test.ts`
- `src/app/api/roles/the-role-doors-keep-an-action-with-its-screen.test.ts`

757 existing test files import or read the 18 source files this step names; the closest:

- `src/components/screens/the-busiest-screens-keep-the-main-action-and-fold-the-rest.test.tsx`
- `src/lib/the-app-speaks-the-same-session.test.ts`
- `src/lib/a-new-member-of-staff-opens-on-clean.test.ts`
- `src/app/api/apps/the-media-buyer-registers-as-an-installed-app.test.ts`
- `src/app/api/confirmation/desks/no-write-door-acts-as-the-agent.test.ts`
- `src/app/api/confirmation/each-confirmation-door-asks-its-own-key.test.ts`
- `src/app/api/confirmation/postpone-landing.test.ts`
- `src/app/api/control/the-blacklist-changes-on-its-own-key.test.ts`
- `src/app/api/finance/exchange-rates/the-rates-door-asks-the-partners-key.test.ts`
- `src/app/api/finance/partners/draws/backfill/the-owner-fills-old-draws-at-todays-rate.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-127](findings/security.md#a-127) · [A-128](findings/security.md#a-128) · [A-129](findings/security.md#a-129) · [A-131](findings/security.md#a-131) · [A-132](findings/security.md#a-132). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-47: The audit trail, the permission screens and the apps' addresses

Closes A-127, A-128, A-129, A-131, A-132 of docs/audit/2026-12-oms-audit/01-findings.md (step F-47 of 02-fix-plan.md).

**What must work**
- The super admin's sign-in, sign-out, two-factor, passkey and password changes are in the audit log.
- «موظف جديد» and «تغيير الدور» either work with their own keys or say why they cannot.
- An app's webhook is never posted to an address inside the server's own network.
- The five screens no longer fire a read that always refuses their own reader.
- The countries card of a holder of «إدارة البلدان» says it changes nothing.

**Tests** (each fails before the change and passes after it)
- «a super admin's sign-in leaves an audit row» (a Prisma mock asserting `auditLog.create` gets an existing company id) + a source test «no audit write names the literal 'platform'».
- A component test for the two dialogs on 403; «the registration refuses an IP literal, `localhost`, a one-word name»; a guard test «a screen's own fetches accept one of the screen's keys»; a component test for both kinds of employee.
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- Two companies and a super admin who stands in none.
- An app registered today on an internal address (list them first).
- A role that holds `users.create` without `roles.view`.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- open questions of 03-decisions-for-ahmad.md answered first: D-40, D-41, D-42, D-43
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-48"></a>
### F-48 — Performance: read what the screen shows

| | |
|---|---|
| Closes | [A-028](findings/confirmation.md#a-028) (متوسط) · [A-061](findings/inventory.md#a-061) (متوسط) · [A-063](findings/inventory.md#a-063) (متوسط) · [A-120](findings/admin.md#a-120) (متوسط) · [A-020](findings/orders.md#a-020) (منخفض) · [A-067](findings/inventory.md#a-067) (منخفض) |
| Risk | medium for the stock screens (displayed stock and cost figures must match number for number); low for the rest |
| Migration | no |
| Money | no (cost figures are shown, not written) |
| Stock | no (shown, not written) |
| Customer data | protects (fewer names and phones on the wire, A-028) |
| Order creation | no |
| Published contract | no |
| Owner first | nothing — it can start now |
| After | F-13 (the desk's writes), F-01 (the drafts registry, for A-020) |

**Findings closed**

- [A-028](findings/confirmation.md#a-028) — متوسط — The desk door reads up to 500 held orders with every relation on every load
- [A-061](findings/inventory.md#a-061) — متوسط — «حركات المخزون» shows the newest 100 movements only with no way to the older ones, and the product page's link «سجل حركات هذا المخزون» opens the whole ledger unfiltered
- [A-063](findings/inventory.md#a-063) — متوسط — «أرصدة المخزون», «المنتجات» and «التصنيع» read every batch ever written for the store on every load, with no pages — and a return writes a new batch per line
- [A-120](findings/admin.md#a-120) — متوسط — The assistant's doors run the heaviest report on every question, outside the reports lane, and one of them reads every customer of the store
- [A-020](findings/orders.md#a-020) — منخفض — A note typed in «ملاحظات داخلية» but not added is not saved by a decision, and one order window fires about seventeen reads (the governorates four times)
- [A-067](findings/inventory.md#a-067) — منخفض — «رموز الأصالة» and «باركود المنتجات»: the list is cut at 500 with no pages and no server search — what lies beyond can be neither seen nor deleted from the screen

**The rule the system must follow**

A screen costs what it shows: the answer to a press carries the fresh row, a ledger is read to its beginning by pages, a report is computed once per minute per key, and a window opens with one read of what its cards share.

**Code change**

- A-028: the two desk doors return the updated order and the screen patches the list in place; page `work`; keep the full read for mount and tab return.
- A-063: `api/inventory/route.ts GET` — replace `include: { batches }` by `productionBatch.groupBy({ by: ['productId'], _sum })` plus a read of live batches only (`quantityRemaining > 0`) where a detail is needed; «آخر كلفة» by ONE read for all the products (a raw `DISTINCT ON ("productId")` over the batches whose `costPerUnit` is above zero, ordered `productionDate`, `createdAt`, `id`, all three newest first — the include's own order reversed, and the same «newest COSTED batch» the code takes today: `src/app/api/inventory/route.ts:47`, `:122-123`) — not an ordered `take: 1` per product, which is one query per product on a screen that lists them all; and look at the SQL Prisma's own `distinct` sends before relying on it (it can read every row and filter in the process); `countRuns` and `firstStocked` computed in the database. `api/products/route.ts`: the same, with a default `take` and a server-side search.
- A-061: `InventoryMovementsScreen.tsx` — a `before` state and «حركات أقدم»; read `?product=` from `useSearchParams`; `ProductStock.tsx:169` → `/inventory/movements?product=${productId}`; the door's cursor becomes `(createdAt, id)`.
- A-067: the two doors («رموز الأصالة», «باركود المنتجات») accept `q` and `cursor` and return `total`; the card and the screen send the search to the server and show «اعرض المزيد».
- A-120: wrap the assistant's three calls in `heavyOnce` under a key whose FIRST WORD IS THEIR OWN and that names the question whole — company · store · window, as `heavyOnce` asks of every key (`src/lib/heavy-lane.ts:122`); `src/app/api/ai/daily-summary/route.ts:81` asks for every store at once (`storeId: null`) and its key says so — or read the dashboard's own bundle and take its `analytics`. Not the dashboard's key itself: that key (first word `analytics`, `src/lib/analytics-answer.ts:270-284`) keeps the whole `computeBundle` bundle, and `heavyOnce` hands back what is kept without looking at its shape (`src/lib/heavy-lane.ts:128`), so `getCompanyAnalytics` under the same key would give one door the other's answer. Replace the customers read with `groupBy(['city'])` + `aggregate`.
- A-020: `OrderNotes` registers in the drafts registry of F-01; the window passes the governorates it already holds to its cards (one read instead of one per card).

**Tests that must fail before and pass after**

Scripts and outputs of the audit to run again on the branch (local copy only):

- [`runtime/look.mjs`](proofs/runtime/look.mjs.md) — A-020
- [`runtime/s-multi.mjs`](proofs/runtime/s-multi.mjs.md) — A-020

To write with the fix:

- A call-count test on the desk screen; a test that counts the rows read for a product with N empty batches (must not grow with N); «الضغط على حركات أقدم يرسل before»; «الرابط من صفحة المنتج يفتح حركاته فقط»; «الرمز رقم 501 يُعثر عليه بالبحث»; «two questions, one computation»; «two stores never share a kept answer of the assistant, and neither shares one with the dashboard».

**What could break**

- The stock and cost figures shown pass through the rewritten reads: number-for-number equality is the acceptance test.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/app/api/analytics/the-board-answer-is-computed-once-in-the-lane.test.ts`
- `src/components/screens/shughli-the-agents-screen.test.tsx`

237 existing test files import or read the 20 source files this step names; the closest:

- `src/lib/the-inventory-invariants.test.ts`
- `src/components/screens/the-product-page-wears-the-kit.test.tsx`
- `src/components/screens/the-stock-screens-name-their-warehouses.test.tsx`
- `src/app/api/inventory/the-balances-show-places.test.ts`
- `src/app/api/ai/the-assistant-follows-the-employee.test.ts`
- `src/components/orders/a-refused-call-or-lock-is-said.test.tsx`
- `src/components/orders/the-arrows-are-not-drawn-greyed.test.tsx`
- `src/components/orders/the-cost-panel-follows-the-finance-key.test.tsx`
- `src/components/orders/the-order-sheet-reads-in-phone-order.test.tsx`
- `src/components/orders/the-sheet-asks-nothing-on-an-open-trolley.test.tsx`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-028](findings/confirmation.md#a-028) · [A-061](findings/inventory.md#a-061) · [A-063](findings/inventory.md#a-063) · [A-120](findings/admin.md#a-120) · [A-020](findings/orders.md#a-020) · [A-067](findings/inventory.md#a-067). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-48: Performance: read what the screen shows

Closes A-028, A-061, A-063, A-120, A-020, A-067 of docs/audit/2026-12-oms-audit/01-findings.md (step F-48 of 02-fix-plan.md).

**What must work**
- A press on the desk does not re-read up to 500 held orders with every relation.
- «أرصدة المخزون», «المنتجات» and «التصنيع» do not read every batch ever written on every load, and their numbers are the same as before, figure for figure.
- «حركات المخزون» reaches older movements, and the product page's link opens that product's movements.
- «رموز الأصالة» and «باركود المنتجات» reach what lies beyond 500.
- The assistant's doors compute the heavy report once per minute per key.
- One order window fires one read of the governorates.

**Tests** (each fails before the change and passes after it)
- A call-count test on the desk screen; a test that counts the rows read for a product with N empty batches (must not grow with N); «الضغط على حركات أقدم يرسل before»; «الرابط من صفحة المنتج يفتح حركاته فقط»; «الرمز رقم 501 يُعثر عليه بالبحث»; «two questions, one computation»; «two stores never share a kept answer of the assistant, and neither shares one with the dashboard».
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- The tabs' verdicts of the desk (`work-first.ts`) are computed server-side over the whole desk.
- Two movements with the same timestamp on a page boundary.
- An answer of the assistant as old as its kept answer allows — the dashboard keeps a named window 60 seconds and «الكل» five times longer (`src/lib/analytics-answer.ts:282`).

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-49"></a>
### F-49 — Small ends of the screens

| | |
|---|---|
| Closes | [A-013](findings/orders.md#a-013) (متوسط) · [A-014](findings/orders.md#a-014) (متوسط) · [A-016](findings/orders.md#a-016) (متوسط) · [A-017](findings/orders.md#a-017) (متوسط) · [A-018](findings/orders.md#a-018) (منخفض) · [A-019](findings/orders.md#a-019) (منخفض) · [A-021](findings/orders.md#a-021) (منخفض) · [A-029](findings/confirmation.md#a-029) (منخفض) · [A-030](findings/confirmation.md#a-030) (منخفض) · [A-031](findings/confirmation.md#a-031) (منخفض) · [A-065](findings/inventory.md#a-065) (منخفض) · [A-066](findings/inventory.md#a-066) (منخفض) · [A-134](findings/frontend.md#a-134) (منخفض) · [A-135](findings/frontend.md#a-135) (منخفض) · [A-136](findings/frontend.md#a-136) (منخفض) |
| Risk | low — except A-018, which releases stock |
| Migration | no |
| Money | no |
| Stock | YES for A-018 only (an override off «مؤكَّد» releases its reservation — per D-44) |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | [D-44](03-decisions-for-ahmad.md#d-44) (A-018) · [D-45](03-decisions-for-ahmad.md#d-45) (A-066) · [D-46](03-decisions-for-ahmad.md#d-46) (A-134) |
| After | no earlier step |

**Findings closed**

- [A-013](findings/orders.md#a-013) — متوسط — the decision on a change request is written by id alone, not «where it is still pending»
- [A-014](findings/orders.md#a-014) — متوسط — «ملاحظات داخلية»: Enter twice writes the note twice
- [A-016](findings/orders.md#a-016) — متوسط — «الطلبات»: the rows ticked for printing or export are un-ticked by the list's own refresh (every 30 seconds, and each time she comes back to the window)
- [A-017](findings/orders.md#a-017) — متوسط — The product list behind «طلب سريع جديد» and the lines editor is empty for the whole visit after one failed read — or after the dialog was merely closed before the catalogue answered
- [A-018](findings/orders.md#a-018) — منخفض — an override that takes an order off «مؤكَّد» keeps its reserved stock, and its lines can then be edited through neither door
- [A-019](findings/orders.md#a-019) — منخفض — A change request raised by somebody who may decide it is stored «APPROVED — طُبِّق مباشرةً» before anything is applied
- [A-021](findings/orders.md#a-021) — منخفض — «رسوم التوصيل ($)» is written in dollars in every store, its help line prints an old measurement, and the money boxes step by 0.01 in a JOD store
- [A-029](findings/confirmation.md#a-029) — منخفض — The seven counters of «التوزيع» count a returned parcel's replacement twice once it is «لا رد» or «مؤجل»
- [A-030](findings/confirmation.md#a-030) — منخفض — «التوزيع»: the list and the board never refresh by themselves; the strip above them does
- [A-031](findings/confirmation.md#a-031) — منخفض — «اسحب الطلب التالي» in the palette (Ctrl+K) has no busy guard: Enter twice sends two pulls
- [A-065](findings/inventory.md#a-065) — منخفض — The product image gallery on a phone: «تعيين كرئيسية / تحريك / حذف» are invisible over the thumbnail yet take the touch, and no result of any of them is checked
- [A-066](findings/inventory.md#a-066) — منخفض — Product edit: the SKU is checked for a duplicate across the whole company while the rule and the create door are per store, and `status` is written as whatever text arrives
- [A-134](findings/frontend.md#a-134) — منخفض — Timer-driven background reads go through the redirecting client, against the repo's own rule; and a forced sign-in does not bring her back
- [A-135](findings/frontend.md#a-135) — منخفض — 124 `type="number"` boxes in 62 files have no wheel guard: scrolling with the pointer over a focused amount changes the amount
- [A-136](findings/frontend.md#a-136) — منخفض — The shell's counters move by their own clock only: after her own action they stay old for up to a minute

**The rule the system must follow**

Small rules, one per finding: a decision is written only on a request still pending; one press is one write; a tick survives a refresh; a failed read is asked again; a label carries the order's currency; no button works while it cannot be seen.

**Code change**

- A-013: `tx.orderChangeRequest.updateMany({ where: { id, companyId, status: 'PENDING' }, … })`; `count !== 1` → 409 `ALREADY_DECIDED`, before the note is written.
- A-014: a ref guard at the top of `send` in `OrderNotes` (state lags one render), or clear the box before the await and put the text back on failure.
- A-016: in `loadOrders`, keep the ticks of rows still in the list; keep the full clear in `applyFilters` (`:415`).
- A-017: `useProducts` keeps the answer whenever it arrives and, on failure, sets an `error` and clears `asked.current` so the next open (or «أعد المحاولة») asks again; the two order dialogs draw the kit's load-failed state.
- A-018 (per D-44): call `releaseOrderLines` when `from === 'CONFIRMED'` and the target is neither CONFIRMED nor an ending — never after handover (the pin at `a-cancel-on-an-open-trolley-is-refused.test.ts:213-229`).
- A-019: write the «applied» note in the apply step (`PATCH` with `changeRequestId`) and keep «وافق — ينتظر التطبيق» until then; or carry out the apply inside the POST when `readyToApply`.
- A-021: pass `currency` to the tracking section; the label «رسوم التوصيل» and the step of the money boxes come from it; drop the old measurement from the help line.
- A-029: add `notFromReturnedParcelWhere()` to the three stages in `stageWhere` (or narrow RETURNED to NEW / IN_PROGRESS).
- A-030: `useLiveRefresh(load, { everyMs: 60_000 })` in the list of «التوزيع» (keeping page and filters) and the board (not while dragging).
- A-031: `CommandPalette` holds a `running` ref in `go` for `run` rows (cleared in `pullNext`'s `finally`).
- A-065: `ProductDetailScreen.tsx:302` — `pointer-events-none group-hover:pointer-events-auto`, and on `useIsPhone` a visible row of buttons under the thumbnail; the three functions check `res.ok` and show `toast.failed`.
- A-066 (per D-45): `products/[id]/route.ts:220-222` adds `storeId: existing.storeId` to the SKU check; before `:320` (and `route.ts:323`) refuse a `status` outside `PRODUCT_STATUSES` with 400; `ProductEditDialog` sends the difference only.
- A-134: `apiFetch(…, { background: true })` returns the 401 / 400 instead of navigating, used by the ten timer loaders; carry a same-origin `?next=<path>` through `proxy.ts` and the 401 redirect and honour it after sign-in (per D-46).
- A-135: in the kit `Input` and the raw `<input type="number">`: `onWheel={(e) => e.currentTarget.blur()}`, or move the money boxes to text with `inputMode="decimal"` as the newer screens do.
- A-136: one small event (`window.dispatchEvent(new Event('zaki:work-changed'))`) after the desk's and the carts' writes, which the three pollers listen to through their existing gates. Those gates stop only a hidden tab and a call still out (`src/components/shell/NotificationsProvider.tsx:134-143`), so the event is coalesced before it reaches them: one read per poller a second or two after her LAST press — not three reads for every press of every agent, on top of the desk's own read (A-028).

**Tests that must fail before and pass after**

Already written by the audit (they fail on `7af334d`; copy into `src/` with the fix):

- [`orders/a-decision-is-written-only-on-a-request-still-pending.test.ts`](proofs/orders/a-decision-is-written-only-on-a-request-still-pending.test.ts.md) — A-013
- [`orders/one-note-is-sent-once.test.tsx`](proofs/orders/one-note-is-sent-once.test.tsx.md) — A-014
- [`orders/the-ticks-survive-the-refresh.test.tsx`](proofs/orders/the-ticks-survive-the-refresh.test.tsx.md) — A-016
- [`frontend/a-failed-catalogue-read-is-asked-again.test.tsx`](proofs/frontend/a-failed-catalogue-read-is-asked-again.test.tsx.md) — A-017
- [`confirmation/the-seven-counters-count-a-returned-parcels-order-once.test.ts`](proofs/confirmation/the-seven-counters-count-a-returned-parcels-order-once.test.ts.md) — A-029
- [`frontend/the-palette-pulls-once-per-press.test.tsx`](proofs/frontend/the-palette-pulls-once-per-press.test.tsx.md) — A-031

Scripts and outputs of the audit to run again on the branch (local copy only):

- [`runtime/scenario-notes`](proofs/runtime/scenario-notes.md) — A-019
- [`verify/wheel-run.mjs`](proofs/verify/wheel-run.mjs.md) — A-135

To write with the fix:

- The seven proof files must pass (a decision only on a request still pending; one note is sent once; the ticks survive the refresh; a failed catalogue read is asked again; the seven counters count a returned parcel's order once; the palette pulls once per press — and the Escape/draft files belong to F-35).
- One small test per remaining item, named in its finding's note below; for A-136, «ten presses inside a second make one read per poller».

**What could break**

- A-018 writes stock: it is the one part of this step that needs a route test against the reservation ledger and the owner's word.
- The list door of «التوزيع» runs about 25 counts per read (`orders/route.ts:92-117`): a 60-second cadence, not faster.

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/app/api/orders/[id]/change-requests/raising-a-lines-request.test.ts`
- `src/app/api/confirmation/distribution/orders/the-seven-counters-split-the-list-by-stage.test.ts`
- `src/components/ui/Button.test.tsx`

743 existing test files import or read the 43 source files this step names; the closest:

- `src/components/screens/a-board-draws-no-zeros-while-it-waits.test.tsx`
- `src/components/screens/a-held-order-shows-whose-it-is.test.tsx`
- `src/components/screens/a-refused-board-is-not-drawn-as-zeros.test.tsx`
- `src/components/screens/the-board-has-three-views.test.tsx`
- `src/components/screens/the-orders-screens-fit-a-phone.test.tsx`
- `src/components/orders/a-refused-call-or-lock-is-said.test.tsx`
- `src/components/orders/the-arrows-are-not-drawn-greyed.test.tsx`
- `src/components/orders/the-cost-panel-follows-the-finance-key.test.tsx`
- `src/components/orders/the-order-cards-fit-a-phone.test.tsx`
- `src/components/orders/the-order-sheet-reads-in-phone-order.test.tsx`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-013](findings/orders.md#a-013) · [A-014](findings/orders.md#a-014) · [A-016](findings/orders.md#a-016) · [A-017](findings/orders.md#a-017) · [A-018](findings/orders.md#a-018) · [A-019](findings/orders.md#a-019) · [A-021](findings/orders.md#a-021) · [A-029](findings/confirmation.md#a-029) · [A-030](findings/confirmation.md#a-030) · [A-031](findings/confirmation.md#a-031) · [A-065](findings/inventory.md#a-065) · [A-066](findings/inventory.md#a-066) · [A-134](findings/frontend.md#a-134) · [A-135](findings/frontend.md#a-135) · [A-136](findings/frontend.md#a-136). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-49: Small ends of the screens

Closes A-013, A-014, A-016, A-017, A-018, A-019, A-021, A-029, A-030, A-031, A-065, A-066, A-134, A-135, A-136 of docs/audit/2026-12-oms-audit/01-findings.md (step F-49 of 02-fix-plan.md).

**What must work**
- Two supervisors deciding one change request: the second is told it was already decided.
- Enter twice on «ملاحظات داخلية» writes one note.
- The rows ticked for printing survive the list's own refresh.
- «طلب سريع جديد» asks for the catalogue again after a failed read and says the catalogue did not load.
- «رسوم التوصيل» carries the store's currency.
- The seven counters of «التوزيع» count a returned parcel's replacement once; the list and the board refresh by themselves.
- «اسحب الطلب التالي» in the palette pulls once per press.
- On a phone the gallery's buttons are visible where they take the touch.
- A wheel over a focused amount does not change it.
- The shell's counters move after her own action.

**Tests** (each fails before the change and passes after it)
- the audit's proof `orders/a-decision-is-written-only-on-a-request-still-pending.test.ts`, copied into src/ beside the code it tests
- the audit's proof `orders/one-note-is-sent-once.test.tsx`, copied into src/ beside the code it tests
- the audit's proof `orders/the-ticks-survive-the-refresh.test.tsx`, copied into src/ beside the code it tests
- the audit's proof `frontend/a-failed-catalogue-read-is-asked-again.test.tsx`, copied into src/ beside the code it tests
- the audit's proof `confirmation/the-seven-counters-count-a-returned-parcels-order-once.test.ts`, copied into src/ beside the code it tests
- the audit's proof `frontend/the-palette-pulls-once-per-press.test.tsx`, copied into src/ beside the code it tests
- The seven proof files must pass (a decision only on a request still pending; one note is sent once; the ticks survive the refresh; a failed catalogue read is asked again; the seven counters count a returned parcel's order once; the palette pulls once per press — and the Escape/draft files belong to F-35).
- One small test per remaining item, named in its finding's note below; for A-136, «ten presses inside a second make one read per poller».
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- A-018 never releases the stock of a parcel that was handed over.
- A row that left the list loses its tick.
- A SKU that exists in another store (D-45).
- A background read on an expired session does not throw her out of a form.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- open questions of 03-decisions-for-ahmad.md answered first: D-44, D-45, D-46
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

<a id="f-50"></a>
### F-50 — Two small finance ends

| | |
|---|---|
| Closes | [A-081](findings/finance.md#a-081) (منخفض) · [A-082](findings/finance.md#a-082) (منخفض) |
| Risk | low to medium |
| Migration | no |
| Money | YES (a profit line gains its commission; a door is retired or narrowed) |
| Stock | no |
| Customer data | no |
| Order creation | no |
| Published contract | no |
| Owner first | nothing — it can start now |
| After | no earlier step |

**Findings closed**

- [A-081](findings/finance.md#a-081) — منخفض — After «تراجع عن التسليم» and a real second delivery the order's profit line misses its commission, and the reversed original entry can be promoted
- [A-082](findings/finance.md#a-082) — منخفض — `PATCH /api/orders/[id]/finance` has no screen, moves an order out of SETTLED with no wallet movement, and a hand-collected order can then be collected a second time

**The rule the system must follow**

A reversed entry is read as reversed everywhere; and a door with no screen that moves an order out of «settled» without a wallet movement is retired or made to agree with the filters.

**Code change**

- A-081: as planned under RV2229 — read `reversedBy` in both places (the order's profit line after «تراجع عن التسليم» and a real second delivery; the reversed original entry).
- A-082: mark `PATCH /api/orders/[id]/finance` as retired, or make the refund states count as settled in the two «not SETTLED» filters.

**Tests that must fail before and pass after**

To write with the fix:

- «after an undo and a second delivery the profit line carries its commission, and the reversed entry cannot be promoted».
- «a hand-collected order moved out of SETTLED by the door is not collected twice» (or: the door answers 410).

**What could break**

- A caller of the screenless door (none found in the screens; an integration would be told 410).

**Existing tests that protect it**

Named by the auditors and checked to exist:

- `src/lib/the-settlement-invariants.test.ts`
- `src/lib/commission-settled-promotion.test.ts`

66 existing test files import or read the 3 source files this step names; the closest:

- `src/lib/a-total-is-not-a-unit-price.test.ts`
- `src/app/api/finance/each-cash-and-settlement-door-asks-its-own-key.test.ts`
- `src/app/api/orders/[id]/a-cost-nobody-typed.test.ts`
- `src/app/api/orders/[id]/an-order-is-settled-where-its-money-lands.test.ts`
- `src/lib/a-new-member-of-staff-opens-on-clean.test.ts`
- `src/lib/a-return-counts-every-piece.test.ts`
- `src/lib/all-means-all.test.ts`
- `src/lib/analytics-cost-allocation.test.ts`
- `src/lib/cod-vitals.test.ts`
- `src/lib/commission.test.ts`

The auditors' own fix notes — the alternatives they weighed, the lines they would change, the tests they would pin — are printed under each finding («How the auditor would fix it»): [A-081](findings/finance.md#a-081) · [A-082](findings/finance.md#a-082). Where a note and this step differ, this step is the lead's ruling.

**DEFINITION OF DONE — paste at the top of the PR**

````markdown
## DEFINITION OF DONE — F-50: Two small finance ends

Closes A-081, A-082 of docs/audit/2026-12-oms-audit/01-findings.md (step F-50 of 02-fix-plan.md).

**What must work**
- After «تراجع عن التسليم» and a real second delivery the order's profit line shows its commission, and the reversed entry cannot be paid.
- An order cannot be taken out of «مسوّى» by a door with no screen and then collected again.

**Tests** (each fails before the change and passes after it)
- «after an undo and a second delivery the profit line carries its commission, and the reversed entry cannot be promoted».
- «a hand-collected order moved out of SETTLED by the door is not collected twice» (or: the door answers 410).
- every existing test stays green without being edited, except a test this block names as pinning the old behaviour

**Edge cases**
- Two undos in a row.
- A refund state.

**Blockers**
- CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked
- a money figure is on this step's path: the owner's written yes is quoted in the PR, and the PR shows the figure before and after on one example
- anything noticed outside this block goes to BACKLOG_P2.md («من المراجعات»), not into this PR
````

