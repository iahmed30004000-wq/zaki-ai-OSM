# Findings — Confirmation desk («شغلي», «التوزيع», «متابعة التأكيد»)

Part of [01-findings.md](../01-findings.md) (the method, the severity scale and the index of all 136 findings are there). This file: **10 findings** — 2 عالي · 5 متوسط · 3 منخفض. Each is closed by one step of [02-fix-plan.md](../02-fix-plan.md).

| ID | Sev. | Finding | Proof | Fix |
|---|---|---|---|---|
| [A-022](#a-022) | عالي | Her own autosave and her own outcome press race on one version: the typed field is lost silently, or the outcome is refused «عدّله شخص آخر» | failing test | [F-13](../02-fix-plan.md#f-13) |
| [A-023](#a-023) | عالي | «رجّعه للطابور» / «للطابور» on «التوزيع» turns a postponed order into NEW: it is no longer «مؤجل» and the next pull can deal it before the customer's date | failing test | [F-14](../02-fix-plan.md#f-14) |
| [A-024](#a-024) | متوسط | A postponement to today is sent as 10:00 of today: always refused after ten, although the date field offers today | failing test | [F-14](../02-fix-plan.md#f-14) |
| [A-025](#a-025) | متوسط | «تأجيل» / «متابعة» / «العميل رفض»: the panel closes before the door answers, so a refusal throws away what she chose | failing test | [F-13](../02-fix-plan.md#f-13) |
| [A-026](#a-026) | متوسط | The «تعديل الطلب» panel follows her to the next order, even one whose edit is shut | failing test | [F-13](../02-fix-plan.md#f-13) |
| [A-027](#a-027) | متوسط | An order that is no longer hers stays on her screen: a refused press does not re-read the desk, and the desk has no timer | failing test | [F-13](../02-fix-plan.md#f-13) |
| [A-028](#a-028) | متوسط | The desk door reads up to 500 held orders with every relation on every load | code read (independently re-read: confirmed) | [F-48](../02-fix-plan.md#f-48) |
| [A-029](#a-029) | منخفض | The seven counters of «التوزيع» count a returned parcel's replacement twice once it is «لا رد» or «مؤجل» | failing test | [F-49](../02-fix-plan.md#f-49) |
| [A-030](#a-030) | منخفض | «التوزيع»: the list and the board never refresh by themselves; the strip above them does | code read (independently re-read: confirmed) | [F-49](../02-fix-plan.md#f-49) |
| [A-031](#a-031) | منخفض | «اسحب الطلب التالي» in the palette (Ctrl+K) has no busy guard: Enter twice sends two pulls | failing test | [F-49](../02-fix-plan.md#f-49) |

---

<a id="a-022"></a>
## A-022 — Her own autosave and her own outcome press race on one version: the typed field is lost silently, or the outcome is refused «عدّله شخص آخر»

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Confirmation desk («شغلي», «التوزيع», «متابعة التأكيد») |
| Class | draft-loss | race |
| Proof | failing test |
| Closed by | [F-13](../02-fix-plan.md#f-13) |
| Found as | `confirmation-01` |

**Where**

- `src/components/screens/confirmation/InlineOrderEdit.tsx:59-69` (`flush`), `:71-75` (600 ms timer), `:90` (blur), `:52-57` (unmount only clears the timers)
- `src/components/screens/ConfirmationMineScreen.tsx:1480-1488` (`editorFor.save` → `patchOrder(order.id, { expectedVersion: order.version, ...patch }); void load();`), `:1496-1510` (`fieldEditorsFor.save`, the same for «المحافظة» «المنطقة» «العنوان»)
- `src/components/screens/ConfirmationMineScreen.tsx:813-822` (`confirm` → `{ action: 'confirm', expectedVersion: order.version }`), `:899-918` (postpone), `:1148-1162` (reject), the second request of «العميل أجاب» — all read `order.version` of the same render
- `src/components/screens/ConfirmationMineScreen.tsx:731-755` (`act()`: `busyId` is set only by an outcome; a save in flight disables nothing)
- `src/app/api/orders/[id]/route.ts:1252` (`if (expectedVersion !== existing.version)` → 409 `VERSION_CONFLICT`), `:2385` (`where: { id, version: expectedVersion }`)
- `src/app/api/orders/[id]/confirmation/route.ts:508` (`const versionGuard = { version: expectedVersion }`), `:689-695` (`VERSION_CONFLICT`), `:854-862` (the sentence)

**What happens**

she types «ملاحظة للمندوب» (or «رقم تاني», «العنوان», «المنطقة») and presses an outcome. The field's blur starts `PATCH /api/orders/{id}` with `expectedVersion: 4`; the press sends `POST /api/orders/{id}/confirmation` with `expectedVersion: 4` at once, while the PATCH is still on its way. Both doors require the version and bump it, so exactly one wins:
- the PATCH lands first → the outcome is refused 409 «عدّل هذا الطلبَ شخصٌ آخر قبلك — أعد تحميل الصفحة ثم احفظ» — about her own edit; for «تأجيل» / «العميل رفض» the panel is already closed (finding 04);
- the outcome lands first → the order is confirmed / postponed / rejected, the PATCH gets 409, the card has already left the screen, and the courier's note, the second number or the corrected address is gone with nobody told (the toast says «تم تأكيد الطلب …»).
The same between two of her own fields: the second field's PATCH leaves with the version the first one already used whenever she is faster than the desk's re-read (`void load()`; the door is ~55 queries — RV2298) → «ما انحفظ — جرّبي كمان مرة».

**What should happen**

one order, one version, one writer at a time. A press on an order waits for that order's save in flight (or the outcome buttons are disabled while one is), and the next request carries the version the previous answer made. A conflict with herself is never worded as «شخص آخر».

**Steps to reproduce**

1. agent, «شغلي», an order with one logged call. 2. «تعديل الطلب» → type in «ملاحظة للمندوب». 3. Without waiting for «انحفظ — ملاحظة للمندوب», press «تأكيد الطلب». 4. Either the red line «عدّل هذا الطلبَ شخصٌ آخر قبلك — أعد تحميل الصفحة ثم احفظ» appears, or the order is confirmed and the note is not on it. Variant: type «رقم تاني», move straight to «ملاحظة للمندوب», type, leave the field → «ما انحفظ — جرّبي كمان مرة».

**Proof**

test-proof — [`confirmation/her-typing-and-her-outcome-on-the-desk.test.tsx.md`](../proofs/confirmation/her-typing-and-her-outcome-on-the-desk.test.tsx.md), tests 1 and 5 (the real `ConfirmationMineScreen`, layout «شغلي», the PATCH held in flight):
```
× 1 · «تأكيد الطلب» does not leave while her own save of «ملاحظة للمندوب» on the same order is still in flight
AssertionError: expected [ { action: 'confirm', …(1) } ] to deeply equal []
+   { "action": "confirm", "expectedVersion": 4 }
× 5 · her second field does not leave with the version her first save has already used
AssertionError: expected 4 not to be 4 // Object.is equality
```
The server half is code: both doors refuse a stale version (lines above); neither waits for the other.

**Who is hurt**

girls (a refusal that blames a colleague, a second press) · customer / courier (a confirmed order without the note, the second number or the corrected address) · owner (a return the note would have prevented).

**Confidence** — high on the mechanism; medium on how often the silent-loss branch wins (the PATCH usually leaves ~100 ms earlier, so the refusal branch is the common one). A capture of the two requests on the live network tab would settle the frequency.

**Backlog** — none found (RV1121 is the phone outbox's «النسخة تغيّرت» after a lost answer — a different path).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-13](../02-fix-plan.md#f-13))

logical rule — per order the desk keeps ONE chain of writes: a field save and an outcome are links of it, each sent after the previous answered, each with the version that answer carries. Code — `ConfirmationMineScreen.tsx`: a `pendingSaves` ref (orderId → promise) set by `editorFor.save` / `fieldEditorsFor.save` and awaited at the top of `act()`; take the new version from the PATCH answer (or await `load()` instead of `void load()`); `InlineOrderEdit.tsx` / `AddressField.tsx`: flush on unmount instead of only `clearTimeout`; word a 409 that follows her own save as her own. Tests that must fail before and pass after: tests 1 and 5. Risk — an outcome press is slower by one round-trip when a save is in flight; protected by `shughli-the-agents-screen.test.tsx`, `the-card-says-its-case-and-lets-her-edit.test.tsx`, `the-grouped-buttons-keep-the-gates.test.ts`. Migration no. Money/stock no; customer data: nothing new leaves.

---

<a id="a-023"></a>
## A-023 — «رجّعه للطابور» / «للطابور» on «التوزيع» turns a postponed order into NEW: it is no longer «مؤجل» and the next pull can deal it before the customer's date

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Confirmation desk («شغلي», «التوزيع», «متابعة التأكيد») |
| Class | logic |
| Proof | failing test |
| Closed by | [F-14](../02-fix-plan.md#f-14) |
| Found as | `confirmation-02` |

**Where**

- `src/components/confirmation/distribution/journey/OrderJourney.tsx:83-88,158` («رجّعه للطابور» → `DELETE /api/orders/{id}/claim?reason=`)
- `src/components/confirmation/distribution/board/DistributionBoard.tsx:130-137` (chip «للطابور») → `src/app/api/confirmation/distribution/move/route.ts:76-78` (`releaseDoor(… method: 'DELETE')`)
- `src/app/api/confirmation/distribution/move/board.ts:71-78` (the columns are every OPEN order of the agents, postponed ones included)
- `src/app/api/orders/[id]/claim/route.ts:392-393` (`confirmationStatus: 'NEW', status: 'NEW'` on every release; `postponedUntil` / `nextFollowUpAt` stay in the row, unread)
- `src/lib/confirmation-queue.ts:1758-1778` (`readyToPullWhere`: NEW is takeable at once; a date is read only for POSTPONED — `duePostponedWhere:1741-1756`)
- the rule, written by the product itself: `src/app/api/confirmation/postponed/route.ts:126-134` — «it sets the order back to `NEW` — which ERASES that it was ever postponed … So the state is untouched. Only the hands change», and `:169` «ONLY WHEN IT IS DUE».

**What happens**

the «مؤجلة» tab has the right door (`POST /api/confirmation/postponed`: status kept, only when due, a note). The newer «التوزيع» screen offers «رجّعه للطابور» (row journey) and «للطابور» (board) on ANY held order and sends them to the release door, which writes NEW. A postponed order of an absent agent that the supervisor returns to the queue comes back as «جديد», with no «مؤجل» mark; it is old and the pull deals the oldest NEW first — the next free agent calls the customer today, cold. The same when the holder presses «أعِده للطابور» on her own postponed order, and for «لا رد» orders (they come back as «جديد» in counters and chips).

**What should happen**

giving an order back changes the hands, never the state: a postponed order stays «مؤجل» with its date and returns to the pull when the date arrives, a «لا رد» order stays «لا رد».

**Steps to reproduce**

1. agent postpones an order to next week («تأجيل» → «احفظ التأجيل»). 2. supervisor (`orders.release` + `orders.unlock` + `confirmation.reassign`), «التوزيع» → «المراحل» → open the row → «رجّعه للطابور» → write a reason. 3. the list shows the order under «جديد», «مؤجل لاحقاً» drops by one. 4. another agent presses «اسحبي الطلب التالي»: she gets it a week early. HTTP: `DELETE /api/orders/<id>/claim?reason=x` → 200, the row has `confirmationStatus: NEW`.

**Proof**

test-proof — [`confirmation/a-postponed-order-given-back-stays-postponed.test.ts.md`](../proofs/confirmation/a-postponed-order-given-back-stays-postponed.test.ts.md) (the real release door):
```
× the supervisor sends it «للطابور» (the board’s door = this release with a reason): only the hands change
AssertionError: expected 'NEW' to be 'POSTPONED' // Object.is equality
× the agent herself gives it back («أعِده للطابور»): the same
AssertionError: expected 'NEW' to be 'POSTPONED' // Object.is equality
```

**Who is hurt**

customer (called before the day he asked for, by somebody who does not know he asked) · girls (a cold call) · supervisor (counters «مؤجل» / «لا رد» lose the order, «جديد» gains it) · owner (a broken promise is a likelier refusal).

**Confidence** — high for the write and the screens; medium for «the next pull deals it at once» in «الطلب يرجع للطابور فوراً» mode — there the ready filter also reads the date columns (`returnsReadyAnd`, not read line by line), so the order may wait for its date but as «جديد».

**Backlog** — none found in BACKLOG_P2.md / DEFERRED.md (the hazard is described only in the comment of `postponed/route.ts`).

**Lead's note** — The press pass met the same button on the local copy: «إلى الطابور» on «متابعة التأكيد» answered `POST /api/confirmation/postponed` 200 at once, with no question.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-14](../02-fix-plan.md#f-14))

logical rule — a release keeps `confirmationStatus` when it is POSTPONED / FOLLOW_UP_REQUIRED / NO_ANSWER; only IN_PROGRESS goes back to NEW. Code — `src/app/api/orders/[id]/claim/route.ts` (DELETE): write the status conditionally; or make `distribution/move` and `OrderJourney` use the postponed door for postponed orders. Decide with the owner whether a supervisor may return a postponed order BEFORE its date (the postponed door refuses it: `NOT_DUE`). Tests: the two above. Risk — whoever relied on «a released order is NEW» (`applyQueueFilter 'available'`, a manager's claim by number; `the-owner-pulls-back-any-order.test.ts` pins only the 200 and the holder in the `where`); the pull already handles unheld POSTPONED / NO_ANSWER orders. Migration no. Money/stock no; customer data no.

---

<a id="a-024"></a>
## A-024 — A postponement to today is sent as 10:00 of today: always refused after ten, although the date field offers today

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Confirmation desk («شغلي», «التوزيع», «متابعة التأكيد») |
| Class | frontend | logic |
| Proof | failing test |
| Closed by | [F-14](../02-fix-plan.md#f-14) |
| Found as | `confirmation-03` |

**Where**

`src/components/screens/confirmation/shughli/InlineChoices.tsx:52,83` (`min={today}`), `src/components/screens/confirmation/ActionDialogs.tsx:127,157` (the classic dialog, same floor), `src/components/screens/ConfirmationMineScreen.tsx:899-900` (``const at = new Date(`${value.date}T10:00:00`)``), `src/app/api/orders/[id]/confirmation/route.ts:415` (`if (d.getTime() < now.getTime() - 60_000)` → 400 «موعد المتابعة يجب أن يكون في المستقبل»)

**What happens**

the customer says «رنّيلي اليوم المسا». She opens «تأجيل», picks today in «تاريخ المعاودة» (allowed), «الوقت المفضّل للعميل» = evening, «احفظ التأجيل». The desk sends 10:00 of the same day whatever the preferred time; after 10:00 the door refuses, the panel is already closed (finding 04), and the only way through is «بكرة». Two smaller edges of the same lines: «today» and the chips are the UTC date (`toISOString().slice(0, 10)`) — between 00:00 and 03:00 store time «بكرة» is today; and 10:00 is the browser's zone, not the store's.

**What should happen**

what the field offers the door accepts: either today is not offered, or a same-day postponement carries an hour that has not passed (as the phone sheet's chips «+1 س» · «اليوم 6 م» already do).

**Steps to reproduce**

1. agent, «شغلي», after 10:00. 2. «تأجيل» → «تاريخ المعاودة» = today → «احفظ التأجيل». 3. red line «موعد المتابعة يجب أن يكون في المستقبل»; the panel is closed.

**Proof**

test-proof — same desk file, test 3:
```
× 3 · a postponement to TODAY is never sent as a moment that has already passed
AssertionError: expected 1800007200000 to be greater than 1800025200000
```
(sent: 2027-01-15T10:00; now: 2027-01-15T15:00.)

**Who is hurt**

girls (a refusal for a choice the screen offered, then a wrong date «بكرة» to get past it) · customer (called tomorrow instead of this evening).

**Confidence** — high.

**Backlog** — none found.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-14](../02-fix-plan.md#f-14))

logical rule — the due moment of a postponement is its day at the preferred time's hour, never in the past. Code — `submitPostpone`: map `preferredTime` to an hour (`postpone-reasons.ts`), for today use `max(that hour, now + 1 h)`; compute «today» from the store's day (`serverNow` + the country's timezone). Tests: test 3; `shughli-the-agents-screen.test.tsx:340-350` pins `T10:00:00` for a future day with «صباحاً (9-12)» and stays green if morning maps to 10:00. Risk — the plan's own dates read `nextFollowUpAt`; an evening hour moves when the order surfaces. Migration no. Money/stock/customer-data no.

---

<a id="a-025"></a>
## A-025 — «تأجيل» / «متابعة» / «العميل رفض»: the panel closes before the door answers, so a refusal throws away what she chose

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Confirmation desk («شغلي», «التوزيع», «متابعة التأكيد») |
| Class | draft-loss |
| Proof | failing test |
| Closed by | [F-13](../02-fix-plan.md#f-13) |
| Found as | `confirmation-04` |

**Where**

`src/components/screens/confirmation/shughli/OutcomeButtons.tsx:161-162` (`setPanel(null); presses.onSchedule(value)`), `:175-176` (the same for the rejection), `src/components/screens/ConfirmationMineScreen.tsx:905` and `:1149` (`setDialog(null)` before `act` in the classic dialogs), `:731-755` (`act()` on failure: the sentence only)

**What happens**

any refusal of the confirmation door (version conflict — finding 01 makes it common —, «موعد المتابعة يجب أن يكون في المستقبل», the postponement limit, NOT_HELD, a network error) arrives after the panel is gone: the date, the preferred time, the follow-up reason, the rejection reason and the typed note («التفاصيل (إلزامية)» is at least five characters) must be entered again.

**What should happen**

what she typed stays until the door says yes.

**Steps to reproduce**

1. «العميل رفض» → «سبب آخر» → type the details → «ألغِ الطلب» while the order's version is stale (e.g. right after an inline save). 2. the red line appears; the panel and the text are gone.

**Proof**

test-proof — same desk file, test 4:
```
× 4 · a postponement the door refuses keeps the date and the note she chose
AssertionError: expected null not to be null
```

**Who is hurt**

girls (retyping during a call; a shorter note the second time).

**Confidence** — high.

**Backlog** — none found.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-13](../02-fix-plan.md#f-13))

logical rule — a panel closes on success. Code — `OutcomeButtons.tsx`: make `onSchedule` / `onReject` return the promise of `act` and close on fulfilment; `submitPostpone` / `submitReject`: close the dialog in `after`. Tests: test 4; a twin for the rejection. Risk — small (the button already has `busy`); protected by `shughli-the-agents-screen.test.tsx`. Migration no. Money/stock/customer-data no.

---

<a id="a-026"></a>
## A-026 — The «تعديل الطلب» panel follows her to the next order, even one whose edit is shut

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Confirmation desk («شغلي», «التوزيع», «متابعة التأكيد») |
| Class | frontend |
| Proof | failing test |
| Closed by | [F-13](../02-fix-plan.md#f-13) |
| Found as | `confirmation-05` |

**Where**

`src/components/screens/confirmation/shughli/ShughliDesk.tsx:160-187` (`<ActiveOrderCard order={o} … />` — no `key`), `src/components/screens/confirmation/shughli/ActiveOrderCard.tsx:118` (`const [editing, setEditing] = React.useState(false)`), `:254-267` (the toggle is `disabled` with 0 attempts, yet `{editing && editor}` draws), `src/components/screens/ConfirmationMineScreen.tsx:1480-1488` (any non-ok answer → `{ ok: false }`), `src/app/api/orders/[id]/route.ts:1769-1790` (409 `CONTACT_FIRST` for the holder with no attempt; `customerAltPhone` and `customerNotes` are in `CHANGEABLE_FIELDS`, `src/lib/change-request-fields.ts:49-52`)

**What happens**

React keeps the card's instance when the active order changes, so «تعديل الطلب» opened on order A is open on order B. If B has no logged call, its button is disabled (she cannot even close the panel) but the two fields are there; what she types is refused by the door and the panel says «ما انحفظ — جرّبي كمان مرة» — with no reason, and trying again never works. The same root keeps `RequiredBlock`'s set of opened fields from the order before (from reading only; no test).

**What should happen**

a card's open/closed state belongs to its order; a panel whose button is disabled is not drawn.

**Steps to reproduce**

1. order A (one call logged): «تعديل الطلب». 2. «تأكيد الطلب». 3. order B (no call) is in front of her with «رقم تاني» / «ملاحظة للمندوب» open and «تعديل الطلب» greyed. 4. type a note → «ما انحفظ — جرّبي كمان مرة».

**Proof**

test-proof — same desk file, test 2:
```
× 2 · the «تعديل الطلب» panel opened on one order is not open on the next one she gets
AssertionError: expected <section …(3)>…(3)</section> to be null
```

**Who is hurt**

girls (a note she believes she saved before calling; a message that tells her to retry what can never pass).

**Confidence** — high.

**Backlog** — none found.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-13](../02-fix-plan.md#f-13))

logical rule — per-order UI state resets with the order. Code — `ShughliDesk.tsx › ordinaryCard`: `key={o.id}` on `ActiveOrderCard`, and draw `{editing && editor}` only when the toggle is enabled; `editorFor.save`: pass the door's `errorAr` through (as `fieldEditorsFor.save` does). Tests: test 2. Risk — a keyed card remounts on a change of order (its children are already keyed); `the-card-says-its-case-and-lets-her-edit.test.tsx` and `shughli-the-agents-screen.test.tsx` protect the card. Migration no. Money/stock/customer-data no.

---

<a id="a-027"></a>
## A-027 — An order that is no longer hers stays on her screen: a refused press does not re-read the desk, and the desk has no timer

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Confirmation desk («شغلي», «التوزيع», «متابعة التأكيد») |
| Class | caching |
| Proof | failing test |
| Closed by | [F-13](../02-fix-plan.md#f-13) |
| Found as | `confirmation-06` |

**Where**

`src/components/screens/ConfirmationMineScreen.tsx:731-755` (`act()`: `load()` only inside `try`), the desk's `useLiveRefresh(load, { key })` (mount · focus · visibility · online — no `everyMs`; `src/hooks/useLiveRefresh.ts`), `src/lib/confirmation-queue.ts:855-940` (`releaseStaleClaims`) and `:1103-1150` (`returnToThePool`) — holder cleared, version NOT bumped, a bell notification written; the two doors' 403 `NOT_HELD` «اسحب الطلب أولاً — لا يمكن العمل على طلب ليس بين يديك»

**What happens**

when the idle clock releases her order, or the supervisor moves it, the card stays as it was. Every outcome answers the same red sentence and the card stays; inline fields answer «ما انحفظ…». Nothing is written by a non-holder (both doors check), so this is confusion and lost typing, not a wrong write.

**What should happen**

a refusal that says the order is not in her hands (NOT_HELD · not found · VERSION_CONFLICT · INVALID_TRANSITION) re-reads the desk, as `fieldEditorsFor.save` already does on a 409.

**Steps to reproduce**

1. agent holds order A and stays on «شغلي». 2. supervisor: «التوزيع» → «حوّل» A to a colleague (or the idle release passes). 3. agent presses «تأكيد الطلب» → «اسحب الطلب أولاً — …»; the card is still there; pressing again gives the same line.

**Proof**

test-proof — same desk file, test 6:
```
× 6 · an order that is no longer hers leaves her screen when the door says so
AssertionError: expected 'PENDING_CONFIRMATIONORD-1بانتظار أول …' not to contain 'ORD-1'
```

**Who is hurt**

girls (time on an order that is gone; typed fields that cannot be saved) · supervisor.

**Confidence** — high for the behaviour; the severity is a judgement (nothing wrong is written).

**Backlog** — none found.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-13](../02-fix-plan.md#f-13))

logical rule — a refusal about holding or freshness is news about the desk. Code — `act()`: in `catch`, for `NOT_HELD` / `VERSION_CONFLICT` / `INVALID_TRANSITION` or status 403/404/409, `await load()` and keep the sentence. Tests: test 6. Risk — one more read of a heavy door on a refusal (finding 07). Migration no. Money/stock/customer-data no.

---

<a id="a-028"></a>
## A-028 — The desk door reads up to 500 held orders with every relation on every load

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Confirmation desk («شغلي», «التوزيع», «متابعة التأكيد») |
| Class | performance |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-48](../02-fix-plan.md#f-48) |
| Found as | `confirmation-07` |

**Where**

`src/app/api/confirmation/mine/route.ts:345-395` (`findMany … take: CLAIM_CAPS.total` = 500 with customer, items, region, attempts …; `closedToday` 50; the confirmed page; per-desk reads after it); callers: every `act()` success (`ConfirmationMineScreen.tsx:743`), every inline save (`:1483`, `:1502`), every return to the tab, «التالي» (`:1127-1133`, twice)

**What happens**

one press on one order re-reads the whole desk (names, phones and addresses of everything she holds), no paging, no «one order» read. With the returns-mode hand limit (5) it is small; under the classic caps (500) it is the heaviest door an agent calls, many times a minute.

**What should happen**

an outcome on one order re-reads that order (or a light summary); the held list is paged or capped by the hand limit in force.

**Steps to reproduce**

1. an agent holding ~200 orders (classic mode). 2. press «لا يرد» on one. 3. the network tab shows `GET /api/confirmation/mine` returning the 200 rows again.

**Proof**

code-proof — the lines above; the backlog's own measurement: «حتى 500 طلب بـ8 علاقات، ~55 استعلام … لحد 3 مرات» (RV2298).

**Who is hurt**

girls (wait after every press — the window of finding 01) · owner (database load at peak).

**Confidence** — medium (not measured here; the numbers are the backlog's).

**Backlog** — RV2298 · RV1557.

**Independent check of `confirmation-07`** — CONFIRMED

- Evidence re-read: src/app/api/confirmation/mine/route.ts:375 — `take: CLAIM_CAPS.total,` with `select: { ...ORDER_SELECT, replacesOrderId: true, winbackListAt: true },` (:377; `ORDER_SELECT` at :96-140 carries the customer's name, phones and address). src/components/screens/ConfirmationMineScreen.tsx:743 — `const fresh = await load();` after every `act()`.
- Corrections: (1) The four reads are 345-394. The 500 is the compile-time default: src/lib/confirmation-queue.ts:71 reads `GAME_NUMBER_DEFAULTS.claimTotal`. (2) "Attempts" are a `_count` in the select (:137); their lines are two further reads (:160, :175). (3) «التالي» reads the desk at :1127 and :1133, and a third time at :1140 when the pull answers `WORK_FIRST`. (4) "Every return to the tab" is `useLiveRefresh` at :654, with no timer. Not measured here either.
- Backlog: RV2298 («طلباتي» re-reads the whole desk — up to 500 orders, 8 relations, about 55 queries — up to 3 times) and RV1557 («التالي» reads the desk before and after the pull) are both right. RV2514 (the same read, with a shared 10–15 second cache proposed) covers it too.
- On the severity: fits; a known item restated, and small where the returns-mode hand limit is on.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-48](../02-fix-plan.md#f-48))

logical rule — the answer to a press carries the fresh row. Code — return the updated order from the two doors and patch the list in place; page `work`; keep the full read for mount and tab return. Tests: a call-count test on the screen. Risk — the tabs' verdicts (`work-first.ts`) are computed server-side over the whole desk. Migration no. Money/stock no; customer data: fewer names and phones on the wire.

---

<a id="a-029"></a>
## A-029 — The seven counters of «التوزيع» count a returned parcel's replacement twice once it is «لا رد» or «مؤجل»

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Confirmation desk («شغلي», «التوزيع», «متابعة التأكيد») |
| Class | logic |
| Proof | failing test |
| Closed by | [F-49](../02-fix-plan.md#f-49) |
| Found as | `confirmation-08` |

**Where**

`src/app/api/confirmation/distribution/orders/query.ts:111-132` (`stageWhere`: NEW and WINBACK add `notFromReturnedParcelWhere()`; NO_ANSWER, DEFERRED_DUE, DEFERRED_LATER do not; RETURNED = every OPEN replacement of a returned parcel), `src/components/confirmation/distribution/list/model.ts:37` («الأربعة الأولى والخامس والسادس مفصولة عن بعض (طلب بعدّاد وحد)»), `src/lib/returns-from-courier.ts:43-50`

**What happens**

a replacement of a returned parcel is in «مرتجع» while it is open; after its first «لا يرد» it is also in «لا رد», after a postponement also in «مؤجل حان/لاحقاً». The six counters the code says are disjoint add up to more than the rows. (An order with an open issue is in none of the six — by design: it has the chip «رقم غلط».)

**What should happen**

the rule the file states: one order, one of the six counters.

**Steps to reproduce**

1. a parcel returns; its replacement is raised and pulled. 2. the agent presses «لا يرد». 3. «التوزيع»: the order is counted under «لا رد» and under «مرتجع».

**Proof**

test-proof — [`confirmation/the-seven-counters-count-a-returned-parcels-order-once.test.ts.md`](../proofs/confirmation/the-seven-counters-count-a-returned-parcels-order-once.test.ts.md):
```
× «NO_ANSWER» leaves it out too
AssertionError: expected '{"confirmationStatus":{"in":["NO_ANSW…' to contain '"replacesOrderId":null'
× «DEFERRED_DUE» leaves it out too
× «DEFERRED_LATER» leaves it out too
```

**Who is hurt**

supervisor (a total that does not match the rows).

**Confidence** — medium — the disjointness is the code's own sentence, but the owner may prefer «مرتجع» to mean every open one; then the sentence in `model.ts` is what is wrong.

**Backlog** — none found.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-49](../02-fix-plan.md#f-49))

logical rule — one of the two wins, in `stageWhere`. Code — add `notFromReturnedParcelWhere()` to the three stages (or narrow RETURNED to NEW/IN_PROGRESS). Tests: the file above; `the-seven-counters-split-the-list-by-stage.test.ts` stays green. Risk — none outside the counters. Migration no. Money/stock/customer-data no.

---

<a id="a-030"></a>
## A-030 — «التوزيع»: the list and the board never refresh by themselves; the strip above them does

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Confirmation desk («شغلي», «التوزيع», «متابعة التأكيد») |
| Class | caching |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-49](../02-fix-plan.md#f-49) |
| Found as | `confirmation-10` |

**Where**

`src/components/confirmation/distribution/list/DistributionOrdersList.tsx:83-97` (loads on mount and on filter change), `src/components/confirmation/distribution/board/DistributionBoard.tsx:46` (mount and after her own move), against `strip/AgentsStrip.tsx:142` (`everyMs: 60_000`) and `QueueHealthLink.tsx:37` (`120_000`)

**What happens**

the supervisor keeps the screen open; «بإيدها» on the strip moves every minute while the seven counters, the rows and the board's columns are those of the moment she opened it. A card she drags may already be confirmed; the door then refuses with its own sentence (nothing wrong is written).

**What should happen**

the numbers of one screen are of one moment.

**Steps to reproduce**

1. open «التوزيع» → «لوحة». 2. an agent confirms an order. 3. after a minute the strip's «أكّدت» rises; the card is still in her column until the supervisor reloads.

**Proof**

code-proof — `grep useLiveRefresh|everyMs|setInterval` over `src/components/confirmation/distribution/**` returns only the strip and the health link.

**Who is hurt**

supervisor (decisions on an old picture; refused moves).

**Confidence** — medium (the heavy list may have been kept off a timer on purpose; no comment says so).

**Backlog** — none found.

**Independent check of `confirmation-10`** — CONFIRMED

- Evidence re-read: src/components/confirmation/distribution/board/DistributionBoard.tsx:46-48 — `useEffect(() => { void load(); }, [load]);` (the only other read is `await load();` at :62, after her own move). src/components/confirmation/distribution/list/DistributionOrdersList.tsx:119 — `}, [baseKey, page, tick]);`. Against src/components/confirmation/distribution/strip/AgentsStrip.tsx:142 — `useLiveRefresh(load, { everyMs: 60_000 });`.
- Corrections: (1) The list's load effect is 97-119 (83-87 is the search debounce, 92-95 the page reset); `tick` moves only from the retry button. (2) Neither refreshes on return to the tab either: the strip and the health link are the only `useLiveRefresh` / `visibilitychange` under the distribution folder. (3) "The door then refuses … (nothing wrong is written)" holds only for a holder of `confirmation.reassign` alone (read, not run). The board's move calls the transfer door in-process (src/app/api/confirmation/distribution/move/route.ts:79), and that door refuses by state only the closed zone (src/app/api/orders/[id]/transfer/route.ts:135 — `if (getZone(state) === 'CLOSED') {`). A confirmed order is `CONFIRMED: 'WAREHOUSE'` (src/lib/order-state.ts:67). So for a mover who also holds `orders.assign` (transfer/route.ts:126) the hand-over of the just-confirmed order is written (:205-211, `claimedById: target.id`). What that hand-over then shows on the desks was not traced. (4) The counts are in src/app/api/confirmation/distribution/orders/route.ts:92-117; the finding's short path reads like the orders list door.
- Backlog: not in the backlog (greps: `DistributionBoard`, `DistributionOrdersList`, `AgentsStrip`, «التوزيع» with «بتتحدّث»). Same class on other screens: RV1092 (the no-answer supervisor tab) and RV2241 (`HeldFlowPanel`, `NoAnswerWatch`).
- On the severity: fits for the confirmation lead; slightly understated for an `orders.assign` holder, whose move of a stale card is written, not refused.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-49](../02-fix-plan.md#f-49))

logical rule — one refresh cadence per screen. Code — `useLiveRefresh(load, { everyMs: 60_000 })` in the list (keeping page and filters) and the board (not while dragging). Tests: a mount test counting reads with fake timers. Risk — the list door runs ~25 counts per read (`orders/route.ts:92-117`). Migration no. Money/stock/customer-data no.

---

<a id="a-031"></a>
## A-031 — «اسحب الطلب التالي» in the palette (Ctrl+K) has no busy guard: Enter twice sends two pulls

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Confirmation desk («شغلي», «التوزيع», «متابعة التأكيد») |
| Class | race |
| Proof | failing test |
| Closed by | [F-49](../02-fix-plan.md#f-49) |
| Found as | `frontend-05` |

**Where**

`src/components/shell/CommandPalette.tsx:145-156` (`pullNext`: `ctx.working(true)` → `apiJson('/api/confirmation/pull', { method: 'POST' })`), `:192` (`run: (ctx) => void pullNext(ctx)`), `:458` (`working: setLooking` — only draws a spinner, `:632`), `:568-575` (`go`: `else row.run?.()` with no check), `:588-591` and `:737` (Enter / click call `go`); compare `src/components/confirmation/PullPanel.tsx:224` (`disabled={owes ? pulling : !data.canPull || pulling || data.waiting === 0}`). Server: `src/lib/confirmation-queue.ts:2253-2261` (inside the pull's transaction: `ownedCounts` → `pullRefusal` → `:727-742` `UNTOUCHED_ORDER`), no lock on the agent (the only lock is per customer, `:2295` `lockCustomerForPull`, `src/lib/twins-follow-the-pull.ts`).

**What happens**

two presses before the first answer send two `POST /api/confirmation/pull`. Each transaction counts her untouched orders before the other has committed, so both pass «سجّل محاولة اتصال على الطلب … قبل سحب طلب جديد» and each claims an order — the palette's own note (`:135-143`) says the box must not be «a way around the caps».

**What should happen**

one pull per gesture (the row is inert while a pull is unanswered).

**Steps to reproduce**

1. Agent with `confirmation.pull`, nothing untouched in her hand, two orders waiting. Ctrl+K. 2. With «اسحب الطلب التالي» lit press Enter twice quickly. 3. Network: two `POST /api/confirmation/pull`; «شغلي»: two new orders with no contact attempt.

**Proof**

test-proof for the client — [`frontend/the-palette-pulls-once-per-press.test.tsx.md`](../proofs/frontend/the-palette-pulls-once-per-press.test.tsx.md):
```
× pressed twice while the first pull is unanswered sends ONE pull
× and Enter twice on the lit row sends ONE pull
AssertionError: expected [ …(2) ] to have a length of 1 but got 2
```
The server half is code-proof; no database test was run.

**Who is hurt**

girls (a second order in her hand she did not ask for; it counts against her pace), supervisor (the «finish what you hold first» rule has a way around it from one keyboard).

**Confidence** — high for the double request (test); medium for the double claim (read, not run).

**Backlog** — RV1504 for the server half («العدّ بيتقرا بلا قفل: ضغطتين بنفس اللحظة من جهازين لنفس الموظفة … فرامل عادة مش دفتر حسابات»). New here: it needs one device and one key, not two devices, and the rule passed is «سجّل محاولة اتصال».

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-49](../02-fix-plan.md#f-49))

in `CommandPalette` hold a `running` ref in `go` for `run` rows (cleared in `pullNext`'s `finally`); server, if wanted, the per-agent advisory lock RV1504 already names. Tests: the file above; a DB test «two pulls of one agent at once claim one order». Risk: low. Migration: no. Money/stock/customer-data: no.

