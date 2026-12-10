# Proofs

This folder holds the evidence behind [01-findings.md](../01-findings.md): **117 pages** (the four pages of the addendum in `ci/` are counted apart, at the end) — failing tests, runtime scripts with their outputs, and the independent readers' files. Every file is a **Markdown page with the code fenced inside it**. Nothing here is executable where it lies, and nothing was added to `src/`: the repository's test runner looks at `src/**/*.test.ts(x)` only, so CI neither runs nor sees these pages.

Everything was run against a throw-away local copy (docker Postgres, the repository's migrations and seed, invented data). No file here contains a real customer, a real phone number or a secret; nothing live was called.

## How to run a failing test

1. Open the page of the test (the tables below name the finding each one proves). Copy the fenced code into a file with the name in the page's title, anywhere under `src/` — for example `src/audit-proofs/<area>/<name>.test.ts`. Imports use the repository's `@/` alias, so the folder does not matter. (The fix step in [02-fix-plan.md](../02-fix-plan.md) says where the test finally lives.)
2. Run it alone:

```bash
JWT_SECRET=x npx vitest run src/audit-proofs/<area>/<name>.test.ts
```

3. At commit `7af334d` it **fails**, for the reason written in the comment at the top of the file. After the fix step named for its finding it must **pass** — that is the «fails before, passes after» of the plan.
4. Some files also hold **control tests that pass today on purpose**: they pin the neighbouring behaviour the fix must not change. The comment above each test says which kind it is.
5. The four files under `verify/` are **characterisation tests**: they pass today because they describe today's behaviour exactly; the fix turns their expectation round (the plan's step says so by name).

Do not leave a copied proof in `src/` on `main` before its fix: a failing test is a red CI.

## What the lead re-ran, and what it showed

All of them, in one run from a scratch folder outside the repository (a vitest config whose `include` points at that folder and whose alias `@` points at `src/`), at commit `7af334d`:

| Area | Folder | Test files | Tests that FAIL today (the proofs) | Tests that pass today (controls) |
|---|---|---|---|---|
| Orders and the order window | `proofs/orders/` | 8 | 8 | 0 |
| Confirmation desk | `proofs/confirmation/` | 4 | 13 | 2 |
| Rules engine and its editor | `proofs/rules/` | 11 | 26 | 8 |
| Products, offers and stock | `proofs/inventory/` | 5 | 7 | 0 |
| Shipping, deliveries, returns | `proofs/shipping/` | 9 | 22 | 9 |
| Finance | `proofs/finance/` | 6 | 12 | 2 |
| Order intake doors | `proofs/intake/` | 13 | 42 | 16 |
| Storefront and landing pages | `proofs/storefront/` | 9 | 12 | 6 |
| Reports, jobs, settings | `proofs/admin/` | 8 | 10 | 3 |
| Store walls, permissions, audit trail | `proofs/security/` | 3 | 8 | 4 |
| Shared frontend kit | `proofs/frontend/` | 8 | 14 | 0 |
| Independent readers (characterisation tests) | `proofs/verify/` | 4 | 0 | 11 |

A failing count is the number of separate assertions of a hole, not the number of findings: several tests can prove one finding from different sides.

## Runtime scripts (`runtime/`)

The scripts drive the LOCAL app through its real pages with Playwright at 1280 px and 390 px, or through its real doors with a small HTTP client that refuses any address but the local one ([api.mjs](runtime/api.mjs.md)). **The browser helper does not check its address:** [crawl-lib.mjs](runtime/crawl-lib.mjs.md) takes `AUDIT_BASE` as it is given — it defaults to the local copy — and several of the scripts that use it WRITE (they confirm an order, record an outcome): never give it any address but a local throw-away copy. Each page ends with the output of its run. To run one again you need the local stack (docker Postgres → `prisma migrate deploy` → the seed with invented data → `next build` → `next start`) and the helper pages beside it; the sign-in the helpers use is the seed's own demo accounts, read from the environment — no password is written in these pages.

The press pass — every button of every screen pressed once at each width — is summarised in [runtime/press-desk.md](runtime/press-desk.md) and [runtime/press-phone.md](runtime/press-phone.md): 92 screens at each width, **0 page errors and 0 server errors**.

### Screenshots (`runtime/shots/`)

Taken by the runtime scripts on the local copy (invented data only).

| File | What it shows |
|---|---|
| [`a001-1-draft-open.jpg`](runtime/shots/a001-1-draft-open.jpg) | A-001 at 1280 px — the edit of «بيانات الطلب» is open: «بلا عرض — سعر مباشر», 3 pieces, 50; not saved |
| [`a001-2-confirm-form.jpg`](runtime/shots/a001-2-confirm-form.jpg) | A-001 at 1280 px — the «تأكيد الطلب» dialog opened over the open draft: it names no quantity, price or offer, and nothing says an edit is unsaved |
| [`a001-3-after-confirm.jpg`](runtime/shots/a001-3-after-confirm.jpg) | A-001 at 1280 px — after the yes: confirmed at 1 piece / 25 on «قطعة واحدة»; the draft is gone |
| [`a001-phone-1-draft-open.jpg`](runtime/shots/a001-phone-1-draft-open.jpg) | A-001 at 390 px — the same draft open on a phone |
| [`a001-phone-2-confirm-form.jpg`](runtime/shots/a001-phone-2-confirm-form.jpg) | A-001 at 390 px — the same dialog on a phone |
| [`a001-phone-3-after-confirm.jpg`](runtime/shots/a001-phone-3-after-confirm.jpg) | A-001 at 390 px — confirmed at the stored 1 piece / 25 |
| [`s9-after.jpg`](runtime/shots/s9-after.jpg) | A-006 — a REFUSED «تأكيد» (somebody else changed the order first): the dialog stays with a tick on its button; the refusal is written behind it |
| [`two-tabs-A-after.jpg`](runtime/shots/two-tabs-A-after.jpg) | A-123 — tab A still says the Syrian store and its currency while it lists and writes the Jordanian store |

## Index

### Orders and the order window — `proofs/orders/`

| Test | Proves |
|---|---|
| [`a-decision-is-written-only-on-a-request-still-pending.test.ts`](orders/a-decision-is-written-only-on-a-request-still-pending.test.ts.md) | A-013 |
| [`a-yes-is-not-recorded-over-an-unsaved-lines-draft.test.tsx`](orders/a-yes-is-not-recorded-over-an-unsaved-lines-draft.test.tsx.md) | A-001 |
| [`escape-closes-only-the-dialog-on-top.test.tsx`](orders/escape-closes-only-the-dialog-on-top.test.tsx.md) | A-015 |
| [`one-note-is-sent-once.test.tsx`](orders/one-note-is-sent-once.test.tsx.md) | A-014 |
| [`saving-one-lines-pieces-keeps-the-other-lines-picks.test.tsx`](orders/saving-one-lines-pieces-keeps-the-other-lines-picks.test.tsx.md) | A-005 |
| [`the-arrows-do-not-carry-an-open-lines-draft-to-another-order.test.tsx`](orders/the-arrows-do-not-carry-an-open-lines-draft-to-another-order.test.tsx.md) | A-002 |
| [`the-ticks-survive-the-refresh.test.tsx`](orders/the-ticks-survive-the-refresh.test.tsx.md) | A-016 |
| [`the-window-gives-each-order-its-own-cards.test.tsx`](orders/the-window-gives-each-order-its-own-cards.test.tsx.md) | A-002 |

### Confirmation desk («شغلي», «التوزيع», «متابعة التأكيد») — `proofs/confirmation/`

| Test | Proves |
|---|---|
| [`a-postponed-order-given-back-stays-postponed.test.ts`](confirmation/a-postponed-order-given-back-stays-postponed.test.ts.md) | A-023 |
| [`her-typing-and-her-outcome-on-the-desk.test.tsx`](confirmation/her-typing-and-her-outcome-on-the-desk.test.tsx.md) | A-022 |
| [`the-seven-counters-count-a-returned-parcels-order-once.test.ts`](confirmation/the-seven-counters-count-a-returned-parcels-order-once.test.ts.md) | A-029 |
| [`todays-confirmed-and-todays-numbers-start-the-day-together.test.ts`](confirmation/todays-confirmed-and-todays-numbers-start-the-day-together.test.ts.md) | A-114 |

### Rules engine and its editor — `proofs/rules/`

| Test | Proves |
|---|---|
| [`a-document-save-must-not-move-the-winback-or-editor-switches.test.ts`](rules/a-document-save-must-not-move-the-winback-or-editor-switches.test.ts.md) | A-032 · A-033 |
| [`a-draft-read-in-one-store-is-never-saved-into-another.test.tsx`](rules/a-draft-read-in-one-store-is-never-saved-into-another.test.tsx.md) | A-123 |
| [`a-duplicate-the-rule-cancelled-at-the-public-door-owes-the-ad-platform-nothing.test.ts`](rules/a-duplicate-the-rule-cancelled-at-the-public-door-owes-the-ad-platform-nothing.test.ts.md) | A-036 |
| [`a-night-window-belongs-to-the-day-it-starts-on.test.ts`](rules/a-night-window-belongs-to-the-day-it-starts-on.test.ts.md) | A-041 |
| [`a-switch-is-read-only-from-a-rule-whose-conditions-hold.test.ts`](rules/a-switch-is-read-only-from-a-rule-whose-conditions-hold.test.ts.md) | A-039 |
| [`a-verdict-on-orders-none-of-which-is-open-is-still-a-decision.test.ts`](rules/a-verdict-on-orders-none-of-which-is-open-is-still-a-decision.test.ts.md) | A-037 |
| [`an-experiment-started-beside-the-draft-outlives-the-next-save.test.ts`](rules/an-experiment-started-beside-the-draft-outlives-the-next-save.test.ts.md) | A-034 |
| [`the-inspector-edits-a-rule-that-pulls-nothing.test.ts`](rules/the-inspector-edits-a-rule-that-pulls-nothing.test.ts.md) | A-038 |
| [`the-owners-list-policy-is-not-swapped-for-the-old-numbers-outside-its-hours.test.ts`](rules/the-owners-list-policy-is-not-swapped-for-the-old-numbers-outside-its-hours.test.ts.md) | A-042 |
| [`the-ready-rules-do-not-throw-away-what-she-has-not-saved.test.tsx`](rules/the-ready-rules-do-not-throw-away-what-she-has-not-saved.test.tsx.md) | A-035 |
| [`what-she-typed-survives-the-mode-switch-the-drawer-and-a-turned-phone.test.tsx`](rules/what-she-typed-survives-the-mode-switch-the-drawer-and-a-turned-phone.test.tsx.md) | A-040 |

### Products, offers and stock — `proofs/inventory/`

| Test | Proves |
|---|---|
| [`an-offer-i-stopped-stays-stopped-when-i-save-its-open-edit.test.tsx`](inventory/an-offer-i-stopped-stays-stopped-when-i-save-its-open-edit.test.tsx.md) | A-059 |
| [`deleting-a-product-is-refused-before-anything-is-lost.test.ts`](inventory/deleting-a-product-is-refused-before-anything-is-lost.test.ts.md) | A-055 |
| [`escape-on-the-count-sheet-does-not-drop-what-i-typed.test.tsx`](inventory/escape-on-the-count-sheet-does-not-drop-what-i-typed.test.tsx.md) | A-133 |
| [`saving-a-sku-does-not-put-back-the-pieces-a-delivery-took.test.ts`](inventory/saving-a-sku-does-not-put-back-the-pieces-a-delivery-took.test.ts.md) | A-056 |
| [`saving-my-count-does-not-send-back-a-line-somebody-else-recounted.test.tsx`](inventory/saving-my-count-does-not-send-back-a-line-somebody-else-recounted.test.tsx.md) | A-057 |

### Shipping: batches, tracking, deliveries, returns — `proofs/shipping/`

| Test | Proves |
|---|---|
| [`a-deleted-empty-batch-does-not-block-the-next-shipment.test.ts`](shipping/a-deleted-empty-batch-does-not-block-the-next-shipment.test.ts.md) | A-043 |
| [`a-held-parcel-rebatched-does-not-keep-a-waybill-that-says-something-else.test.ts`](shipping/a-held-parcel-rebatched-does-not-keep-a-waybill-that-says-something-else.test.ts.md) | A-045 |
| [`a-replacement-raised-by-a-transfer-is-not-put-on-a-trolley-unready.test.ts`](shipping/a-replacement-raised-by-a-transfer-is-not-put-on-a-trolley-unready.test.ts.md) | A-044 |
| [`a-return-is-received-only-for-a-parcel-that-left.test.ts`](shipping/a-return-is-received-only-for-a-parcel-that-left.test.ts.md) | A-050 |
| [`a-shipment-is-made-only-with-a-courier-of-this-store.test.ts`](shipping/a-shipment-is-made-only-with-a-courier-of-this-store.test.ts.md) | A-126 |
| [`a-transfer-from-an-agent-does-not-keep-his-fee-and-his-waybill.test.ts`](shipping/a-transfer-from-an-agent-does-not-keep-his-fee-and-his-waybill.test.ts.md) | A-047 |
| [`the-handover-does-not-leave-a-trolley-member-behind-without-a-word.test.ts`](shipping/the-handover-does-not-leave-a-trolley-member-behind-without-a-word.test.ts.md) | A-044 |
| [`the-order-window-does-not-rename-the-courier-of-a-parcel-that-is-already-his.test.ts`](shipping/the-order-window-does-not-rename-the-courier-of-a-parcel-that-is-already-his.test.ts.md) | A-046 |
| [`the-single-deliver-door-records-one-parcel-once.test.ts`](shipping/the-single-deliver-door-records-one-parcel-once.test.ts.md) | A-052 |

### Finance: commission, statements, wallets, closing, profit — `proofs/finance/`

| Test | Proves |
|---|---|
| [`a-row-matched-before-the-order-changed.test.ts`](finance/a-row-matched-before-the-order-changed.test.ts.md) | A-069 |
| [`a-tier-commission-can-be-paid.test.ts`](finance/a-tier-commission-can-be-paid.test.ts.md) | A-073 |
| [`an-expense-sent-twice-is-one-expense.test.ts`](finance/an-expense-sent-twice-is-one-expense.test.ts.md) | A-078 |
| [`commission-ledger-screen.test.ts`](finance/commission-ledger-screen.test.ts.md) | A-070 · A-071 · A-072 |
| [`the-daily-closing-day.test.ts`](finance/the-daily-closing-day.test.ts.md) | A-076 · A-077 |
| [`the-nightly-accrual-reaches-every-delivered-order.test.ts`](finance/the-nightly-accrual-reaches-every-delivered-order.test.ts.md) | A-068 |

### Order intake doors: WhatsApp, landing chats, Telegram, Zaki Pages, API v1 — `proofs/intake/`

| Test | Proves |
|---|---|
| [`a-clear-yes-is-not-a-refusal-a-question-or-a-later.test.ts`](intake/a-clear-yes-is-not-a-refusal-a-question-or-a-later.test.ts.md) | A-087 |
| [`a-landing-chat-reply-stays-with-the-conversation-it-was-typed-in.test.tsx`](intake/a-landing-chat-reply-stays-with-the-conversation-it-was-typed-in.test.tsx.md) | A-085 |
| [`a-page-of-a-withdrawn-product-takes-no-order.test.ts`](intake/a-page-of-a-withdrawn-product-takes-no-order.test.ts.md) | A-097 |
| [`a-refused-landing-order-leaves-the-cart-order-in-the-queue.test.ts`](intake/a-refused-landing-order-leaves-the-cart-order-in-the-queue.test.ts.md) | A-086 |
| [`a-reply-in-flight-stays-with-its-own-conversation.test.tsx`](intake/a-reply-in-flight-stays-with-its-own-conversation.test.tsx.md) | A-084 |
| [`a-retry-with-the-same-key-never-makes-a-second-order.test.ts`](intake/a-retry-with-the-same-key-never-makes-a-second-order.test.ts.md) | A-091 |
| [`a-telegram-order-the-database-could-not-store-is-not-called-a-duplicate.test.ts`](intake/a-telegram-order-the-database-could-not-store-is-not-called-a-duplicate.test.ts.md) | A-088 |
| [`a-word-that-arrives-while-the-bot-thinks-is-read-before-it-confirms.test.ts`](intake/a-word-that-arrives-while-the-bot-thinks-is-read-before-it-confirms.test.ts.md) | A-090 |
| [`an-order-worth-nothing-is-not-taken-at-the-systems-door.test.ts`](intake/an-order-worth-nothing-is-not-taken-at-the-systems-door.test.ts.md) | A-092 |
| [`eleven-visitors-are-not-one-visitor-when-no-address-is-known.test.ts`](intake/eleven-visitors-are-not-one-visitor-when-no-address-is-known.test.ts.md) | A-093 |
| [`the-head-of-the-thread-is-the-conversation-that-is-open.test.tsx`](intake/the-head-of-the-thread-is-the-conversation-that-is-open.test.tsx.md) | A-084 |
| [`the-open-thread-is-asked-for-news-on-every-tick.test.tsx`](intake/the-open-thread-is-asked-for-news-on-every-tick.test.tsx.md) | A-089 |
| [`the-whole-gate-does-not-confirm-on-a-refusal-the-model-misread.test.ts`](intake/the-whole-gate-does-not-confirm-on-a-refusal-the-model-misread.test.ts.md) | A-087 |

### Storefront and landing pages — `proofs/storefront/`

| Test | Proves |
|---|---|
| [`a-cart-order-carries-the-campaign-that-brought-it.test.tsx`](storefront/a-cart-order-carries-the-campaign-that-brought-it.test.tsx.md) | A-098 |
| [`an-order-one-page-after-the-ad-still-carries-its-campaign.test.tsx`](storefront/an-order-one-page-after-the-ad-still-carries-its-campaign.test.tsx.md) | A-098 |
| [`one-withdrawn-product-does-not-lock-the-whole-cart.test.tsx`](storefront/one-withdrawn-product-does-not-lock-the-whole-cart.test.tsx.md) | A-100 |
| [`the-landing-door-refuses-a-withdrawn-product.test.ts`](storefront/the-landing-door-refuses-a-withdrawn-product.test.ts.md) | A-097 |
| [`the-page-screen-asks-before-taking-a-live-page-down.test.tsx`](storefront/the-page-screen-asks-before-taking-a-live-page-down.test.tsx.md) | A-101 |
| [`the-receipt-says-what-the-order-was-taken-at.test.tsx`](storefront/the-receipt-says-what-the-order-was-taken-at.test.tsx.md) | A-099 |
| [`the-shelf-price-is-the-price-the-door-charges.test.ts`](storefront/the-shelf-price-is-the-price-the-door-charges.test.ts.md) | A-107 |
| [`unsaved-store-edits-survive-returning-to-the-tab.test.tsx`](storefront/unsaved-store-edits-survive-returning-to-the-tab.test.tsx.md) | A-112 |
| [`what-is-typed-during-a-save-is-still-unsaved.test.tsx`](storefront/what-is-typed-during-a-save-is-still-unsaved.test.tsx.md) | A-102 |

### Reports, jobs, settings and administration — `proofs/admin/`

| Test | Proves |
|---|---|
| [`a-delivered-order-with-a-rule-is-paid-even-behind-500-that-have-none.test.ts`](admin/a-delivered-order-with-a-rule-is-paid-even-behind-500-that-have-none.test.ts.md) | A-068 |
| [`a-nightly-job-that-failed-is-tried-again-the-same-night.test.ts`](admin/a-nightly-job-that-failed-is-tried-again-the-same-night.test.ts.md) | A-117 |
| [`a-postponed-order-due-today-is-announced-behind-200-old-ones.test.ts`](admin/a-postponed-order-due-today-is-announced-behind-200-old-ones.test.ts.md) | A-118 |
| [`the-ai-screen-keeps-what-is-typed-when-the-window-comes-back.test.tsx`](admin/the-ai-screen-keeps-what-is-typed-when-the-window-comes-back.test.tsx.md) | A-112 |
| [`the-campaigns-header-spends-only-what-the-period-spent.test.ts`](admin/the-campaigns-header-spends-only-what-the-period-spent.test.ts.md) | A-110 |
| [`the-nightly-backup-reaches-the-database-its-url-names.test.ts`](admin/the-nightly-backup-reaches-the-database-its-url-names.test.ts.md) | A-109 |
| [`the-summary-of-today-is-built-from-today.test.ts`](admin/the-summary-of-today-is-built-from-today.test.ts.md) | A-113 |
| [`the-tiles-and-the-chart-cut-the-same-day-at-the-stores-midnight.test.ts`](admin/the-tiles-and-the-chart-cut-the-same-day-at-the-stores-midnight.test.ts.md) | A-114 |

### Store walls, permissions and audit trail — `proofs/security/`

| Test | Proves |
|---|---|
| [`a-courier-of-another-store-is-used-by-its-id.test.ts`](security/a-courier-of-another-store-is-used-by-its-id.test.ts.md) | A-126 |
| [`a-wallet-is-edited-and-stopped-from-another-store.test.ts`](security/a-wallet-is-edited-and-stopped-from-another-store.test.ts.md) | A-125 |
| [`landing-chats-staff-door-ignores-the-store.test.ts`](security/landing-chats-staff-door-ignores-the-store.test.ts.md) | A-124 |

### Shared frontend kit — `proofs/frontend/`

| Test | Proves |
|---|---|
| [`a-failed-catalogue-read-is-asked-again.test.tsx`](frontend/a-failed-catalogue-read-is-asked-again.test.tsx.md) | A-017 |
| [`a-form-left-open-does-not-ride-the-arrows-onto-the-next-order.test.tsx`](frontend/a-form-left-open-does-not-ride-the-arrows-onto-the-next-order.test.tsx.md) | A-002 · A-011 |
| [`a-stray-press-does-not-throw-away-a-typed-order.test.tsx`](frontend/a-stray-press-does-not-throw-away-a-typed-order.test.tsx.md) | A-133 |
| [`a-timed-out-order-is-sent-again-as-the-same-order.test.tsx`](frontend/a-timed-out-order-is-sent-again-as-the-same-order.test.tsx.md) | A-010 |
| [`an-open-customer-form-does-not-write-back-what-somebody-else-changed.test.tsx`](frontend/an-open-customer-form-does-not-write-back-what-somebody-else-changed.test.tsx.md) | A-002 |
| [`one-escape-closes-one-dialog.test.tsx`](frontend/one-escape-closes-one-dialog.test.tsx.md) | A-015 |
| [`the-order-window-does-not-show-the-previous-order-while-the-next-one-loads.test.tsx`](frontend/the-order-window-does-not-show-the-previous-order-while-the-next-one-loads.test.tsx.md) | A-002 |
| [`the-palette-pulls-once-per-press.test.tsx`](frontend/the-palette-pulls-once-per-press.test.tsx.md) | A-031 |

### The independent readers' files — `proofs/verify/`

| File | What it is |
|---|---|
| [`verify4-batch-door.test.ts`](verify/verify4-batch-door.test.ts.md) | passes today — pins the present behaviour |
| [`verify4-inbound-order.test.ts`](verify/verify4-inbound-order.test.ts.md) | passes today — pins the present behaviour |
| [`verify4-pure.test.ts`](verify/verify4-pure.test.ts.md) | passes today — pins the present behaviour |
| [`verify4-receive-all.test.ts`](verify/verify4-receive-all.test.ts.md) | passes today — pins the present behaviour |
| [`wheel.html`](verify/wheel.html.md) · [`wheel-run.mjs`](verify/wheel-run.mjs.md) | the number-box wheel fact (A-135) |

### Runtime scripts and their outputs — `proofs/runtime/`

| File | What it shows | Proves |
|---|---|---|
| [`a001.mjs`](runtime/a001.mjs.md) | The reference hole (order SY1-2026-2283) replayed press by press at 1280px and 390px. | A-001 |
| [`s1-prevnext.mjs`](runtime/s1-prevnext.mjs.md) | The arrows with the lines form open: the draft of order A is saved onto order B. | A-002 |
| [`s4-customer-draft.mjs`](runtime/s4-customer-draft.mjs.md) | An unsaved address / governorate is dropped by «تأكيد الطلب». | A-003 |
| [`s-multi.mjs`](runtime/s-multi.mjs.md) | Several order-window scenarios: note not added (s6), piece colour not saved (s7), double press (s8), two people (s9), offline (s12). | A-004 · A-006 · A-020 |
| [`l4b.mjs`](runtime/l4b.mjs.md) | The offer and «السعر شامل التوصيل» after an edit of the lines. | A-007 |
| [`l1-l4.mjs`](runtime/l1-l4.mjs.md) | The manual order door and prices (a moderator, no price key). | A-008 |
| [`tz-hydration.mjs`](runtime/tz-hydration.mjs.md) | The hydration error of every page for a browser in Damascus or Amman. | A-116 |
| [`look.mjs`](runtime/look.mjs.md) | What one order window reads when it opens. | A-020 |
| [`sec23.mjs`](runtime/sec23.mjs.md) | A wallet of another store edited by id (an accountant with access to one country). | A-125 · A-132 |
| [`sf02.mjs`](runtime/sf02.mjs.md) | A landing page of a product set «غير نشط» / «نفد المخزون» keeps taking orders. | A-097 |
| [`two-tabs.mjs`](runtime/two-tabs.mjs.md) | Two tabs, one store cookie: the old tab writes into the other store. | A-123 |
| [`lock-expiry.mjs`](runtime/lock-expiry.mjs.md) | The edit lock after its five minutes, two users. | A-006 |
| [`back-refresh.mjs`](runtime/back-refresh.mjs.md) | F5 and the browser's Back with an open draft. | A-015 |
| [`quick-order-slow.mjs`](runtime/quick-order-slow.mjs.md) | «طلب سريع جديد» on a slow line: the second press is a second order. | A-010 |
| [`lp-double.mjs`](runtime/lp-double.mjs.md) | Held: a double press on the landing page's order button. | — |
| [`d4-noanswer-double.mjs`](runtime/d4-noanswer-double.mjs.md) | Held: a double tap on «لا يرد» on the desk at 390px. | — |
| [`variants-save-untouched.mjs`](runtime/variants-save-untouched.mjs.md) | Held: «حفظ المقاسات والألوان» on an untouched form. | — |
| [`ow.mjs`](runtime/ow.mjs.md) | Helpers of the order-window scripts (a fake order, a signed-in session, the window). | helper |
| [`api.mjs`](runtime/api.mjs.md) | A small HTTP client for the LOCAL app only; it refuses any other address. | helper |
| [`crawl-lib.mjs`](runtime/crawl-lib.mjs.md) | Browser helpers of the walk (sign-in kept per account, the inventory of a screen). | helper |
| [`crawl.mjs`](runtime/crawl.mjs.md) | The walk: every screen at both widths. | helper |
| [`press.mjs`](runtime/press.mjs.md) | The press pass: every button of every screen, on a throw-away copy of the local database. | helper |
| [`scenario-notes.md`](runtime/scenario-notes.md) | The doors used to build the local data, the smallest body each one takes, and every refusal or oddity met on the way. | A-009 · A-019 · A-127 |
| [`golden-path.md`](runtime/golden-path.md) | The closing lines of the repo's own golden-path script on the local copy. | A-079 |
| [`walk-pass1-problems.txt`](runtime/walk-pass1-problems.txt.md) | Screens of the first walk that fired a read their own reader is refused. | A-131 |

<!-- ci-addendum:begin -->
## Addendum — `ci/`

Four pages added after the report was closed, for [Appendix C of 01-findings.md](../01-findings.md#appendix-c) (two existing tests that fail by timing) and step [F-00](../02-fix-plan.md#f-00). They are not among the files counted above.

| Page | What it is |
|---|---|
| [ci-history.md](ci/ci-history.md) | the last 200 runs of `ci.yml`, read from the GitHub Actions API (read-only): the 7 red runs on `main`, the test each failed on, and the two families they fall into |
| [the-toast-of-a-cancelled-change-is-said-a-task-after-the-banner-leaves.test.tsx](ci/the-toast-of-a-cancelled-change-is-said-a-task-after-the-banner-leaves.test.tsx.md) | a measurement: how often the toast list is still empty where the save-bar test asserts it, and that waiting for it holds |
| [the-winback-screen-starts-a-second-read-after-its-rows-are-drawn.test.tsx](ci/the-winback-screen-starts-a-second-read-after-its-rows-are-drawn.test.tsx.md) | a measurement: which reads of «استرجاع العملاء» have started where the copy-button test counts them, and that counting afterwards holds |
| [the-two-real-cases-200-times-in-a-row.md](ci/the-two-real-cases-200-times-in-a-row.md) | the two real cases run 200 times in a row, six runs each — as they are on `main` (5 and 6 runs of 6 red) and with the change of F-00 (none red) |

The two measurements **pass**: they count, they do not assert the defect. Run them like any page here, with `AUDIT_OUT=<a file>` to collect the numbers. The page of the repeated cases holds no test of its own: it is the two real files with one option added.
<!-- ci-addendum:end -->
