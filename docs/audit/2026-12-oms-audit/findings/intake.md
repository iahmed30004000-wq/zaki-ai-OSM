# Findings — Order intake doors: WhatsApp, landing chats, Telegram, Zaki Pages, API v1

Part of [01-findings.md](../01-findings.md) (the method, the severity scale and the index of all 136 findings are there). This file: **13 findings** — 6 عالي · 6 متوسط · 1 منخفض. Each is closed by one step of [02-fix-plan.md](../02-fix-plan.md).

| ID | Sev. | Finding | Proof | Fix |
|---|---|---|---|---|
| [A-084](#a-084) | عالي | WhatsApp inbox: an answer that comes back late is written into whichever conversation is open NOW | failing test | [F-28](../02-fix-plan.md#f-28) |
| [A-085](#a-085) | عالي | «رسائل اللاندينج»: one reply box for every conversation — what was typed for one customer sits under the next one and is sent to him | failing test | [F-28](../02-fix-plan.md#f-28) |
| [A-086](#a-086) | عالي | Zaki Pages order door: the cart's automatic order is ended «الزبون طلب بنفسه» BEFORE the customer's own order is taken — a refusal after the form leaves no order | failing test | [F-29](../02-fix-plan.md#f-29) |
| [A-087](#a-087) | عالي | the bot's «clear yes» reads a refusal, a cancel request, a «later» and a question as yes | failing test | [F-30](../02-fix-plan.md#f-30) |
| [A-088](#a-088) | عالي | an inbound order message the database could not store is called a «duplicate», answered 200, and is gone | failing test | [F-31](../02-fix-plan.md#f-31) |
| [A-089](#a-089) | عالي | the open WhatsApp conversation never refreshes by itself: a customer's new message is not drawn until she presses the row again | failing test | [F-28](../02-fix-plan.md#f-28) |
| [A-090](#a-090) | متوسط | the bot confirms on the older «yes» when the customer wrote again while the model was thinking | failing test | [F-30](../02-fix-plan.md#f-30) |
| [A-091](#a-091) | متوسط | `Idempotency-Key` at `/api/v1`: a retry after the answer could not be stored makes a second order; a claim left by a stopped process blocks its key for ever | failing test | [F-40](../02-fix-plan.md#f-40) |
| [A-092](#a-092) | متوسط | the systems door takes an order whose goods are worth nothing | failing test | [F-11](../02-fix-plan.md#f-11) |
| [A-093](#a-093) | متوسط | when the server cannot read the visitor's address, all visitors of the public order doors are ONE visitor: ten orders in ten minutes for everybody | failing test | [F-40](../02-fix-plan.md#f-40) |
| [A-094](#a-094) | متوسط | one hanging app endpoint holds the only worker loop: every other job waits behind «deliver-app-events» | code read (independently re-read: confirmed) | [F-40](../02-fix-plan.md#f-40) |
| [A-095](#a-095) | متوسط | a collision on the order number is retried inside the transaction Postgres has already aborted — systems door, Telegram door, AI intake | code read (independently re-read: confirmed) | [F-40](../02-fix-plan.md#f-40) |
| [A-096](#a-096) | منخفض | a WhatsApp message delivered late moves the conversation's «last message» and the 24-hour window backwards | code read (independently re-read: confirmed) | [F-40](../02-fix-plan.md#f-40) |

---

<a id="a-084"></a>
## A-084 — WhatsApp inbox: an answer that comes back late is written into whichever conversation is open NOW

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Order intake doors: WhatsApp, landing chats, Telegram, Zaki Pages, API v1 |
| Class | draft-loss (with frontend / race) |
| Proof | failing test |
| Closed by | [F-28](../02-fix-plan.md#f-28) |
| Found as | `intake-01` |

**Where**

- `src/components/screens/WhatsAppInboxScreen.tsx:356-374` `sendMessage` — after the await: `afterSent(d.message, text, 'TEXT'); setComposing('');`, on failure `refused(e, 'تعذر إرسال الرسالة'); setRetryText(text);` — nothing asks whether the conversation it was sent from is still open
- `:329-337` `afterSent` — `setMessages((prev) => mergeMessages(prev, [m]))`, `setSelected((s) => (s ? silenced(s) : s))`, and the list row `c.id === selectedIdRef.current` (the conversation open NOW)
- `:128-134` `setComposing` — writes or deletes `draftsRef.current[selectedIdRef.current]`
- the same shape: `:376-394` `sendFile` · `:410-421` `sendTemplate` · `:396-408` `react` · `:340-354` `setBot` (`setSelected((s) => (s ? { ...s, bot: d.bot } : s))`)
- `:431-441` `toggleStatus` — `setSelected({ ...selected, status: next });` · `:443-457` `assign` — `setSelected({ ...selected, assignedUserId: d.assignedUserId, assignedTo: d.assignedTo });` — `selected` is the object captured BEFORE the await
- `:423-429` `retrySend` — `setComposing(retryText); … setTimeout(() => sendMessage(), 50);`
- the guard the two readers have and these writers lack: `:208` and `:248` `if (selectedIdRef.current !== convId) return;`
- `src/components/whatsapp/chat-model.ts:113-118` `mergeMessages` only adds or replaces — a stray message stays in the thread

**What happens**

the request itself goes to the right conversation; its answer is applied to the one open when it returns. If she opened another conversation meanwhile:
1. the message sent to customer A is drawn in customer B's thread; B's row gets A's text as its preview until the next list poll; B's head shows the bot as «موقوف — رد موظف» if B has a bot;
2. what she was typing to B is wiped (`setComposing('')` deletes B's draft) while A's draft keeps the text that already left — back in A, one Enter sends it a second time;
3. on a failed send the error line and «إعادة الإرسال» appear under B, and pressing it puts A's text into B's box;
4. when the answer of «إغلاق المحادثة» or of the «مُسندة إلى:» choice on A returns after B's thread has loaded, the head (name, number, open/closed, assignee) is A's again while the messages on screen and the target of «إرسال» (`selectedId`) are B's.
Nothing corrects the thread or the head by itself (the open thread is never polled — A-089); it lasts until she presses a row again.

**What should happen**

the answer of an action belongs to the conversation it was taken in. The screen's own rule: `:122-126` «DRAFTS: one per conversation…», and the guard at `:208`.

**Steps to reproduce**

1. Agent with `whatsapp.view` + `whatsapp.send` opens «صندوق الواتساب» (`/growth/whatsapp/inbox`), opens customer A, types in «اكتب رسالة...», presses «إرسال» (or sends with «إرفاق صورة» — an upload takes seconds) and presses customer B's row before the answer is back.
2. A's words are in B's thread; anything typed to B meanwhile is gone; back in A the box still holds the sent text.
3. With `whatsapp.assign`: on A choose a name in «مُسندة إلى:», press B's row; when the assign answer arrives after B's thread, the head says A. Type and press «إرسال» → `POST /api/whatsapp/conversations/<B>/messages`.

**Proof**

test-proof, two files (real component, jsdom).
[`intake/a-reply-in-flight-stays-with-its-own-conversation.test.tsx.md`](../proofs/intake/a-reply-in-flight-stays-with-its-own-conversation.test.tsx.md) — 4 failed | 1 passed:
```
FAIL SENT: the message she sent to the first customer is not drawn in the second customer’s thread
     AssertionError: expected [ <span dir="auto"></span>, …(1) ] to have a length of +0 but got 2        (:100)
FAIL SENT: what she was typing to the second customer meanwhile is still in the box
     AssertionError: expected '' to be 'مسودة للثانية'                                                   (:107)
FAIL SENT: back in the first conversation the box is empty — the text that left is not waiting to leave twice
     AssertionError: expected 'عنوانك شارع الجامعة بناية ٣، صح؟' to be ''                               (:115)
FAIL FAILED: «إعادة الإرسال» in the second customer’s thread never sends her the first customer’s text
     AssertionError: expected 'عنوانك شارع الجامعة بناية ٣، صح؟' not to be 'عنوانك شارع الجامعة بناية ٣، صح؟' (:129)
pass CONTROL — she stays in the conversation she wrote in > the message is drawn in that thread and the box empties
```
[`intake/the-head-of-the-thread-is-the-conversation-that-is-open.test.tsx.md`](../proofs/intake/the-head-of-the-thread-is-the-conversation-that-is-open.test.tsx.md) — 2 failed:
```
FAIL she presses «إغلاق المحادثة» on the first customer and opens the second before the answer is back > the head of the thread, and the reply box under it, are the second customer’s
     AssertionError: expected 'زبونة تجريبية أولى' to be 'زبونة تجريبية ثانية'                            (:83)
FAIL she assigns the first customer’s conversation and opens the second before the answer is back > what she then types and sends goes to the customer whose name is on the head of the thread
     AssertionError: expected 'زبونة تجريبية ثانية' to be 'زبونة تجريبية أولى'                            (:111)
```
(second case: the head named the first customer; the POST went to conversation c2.)

**Who is hurt**

girls (a typed reply disappears; her message shows under the wrong customer) · customer (a second copy of a message; in case 4 one customer receives what was written for another) · supervisor (the thread on screen is not what was sent).

**Confidence** — high for the behaviour (tests on the real component). Cases 1–3 need a switch during the send's latency (ordinary with an upload or a fast agent); case 4 needs the PATCH/assign answer to arrive after the next thread's load — a narrow window. Request timings from production would settle the frequency.

**Backlog** — RV2585 covers only the stale value in `retrySend`; the rest: none found.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-28](../02-fix-plan.md#f-28))

- rule: every handler remembers the id it acted on; after its await it updates the list row and the draft BY THAT ID and touches the open thread, head, box and error line only `if (selectedIdRef.current === id)`.
- code: `WhatsAppInboxScreen.tsx` — `sendMessage` / `sendFile` / `sendTemplate` / `react` / `setBot`: `const convId = selectedId` before the await; `afterSent(convId, …)` maps the list by `convId` and guards `setMessages` / `setSelected`; clear the draft with `delete draftsRef.current[convId]`, empty the box only when still open; on failure keep the text as that conversation's draft and show the error only if still open. `toggleStatus` / `assign`: `setSelected((s) => (s && s.id === id ? { ...s, … } : s))`. `retrySend`: send the kept text to its own conversation directly (this part is RV2585).
- tests that must fail before and pass after: the two files above.
- risk: `src/components/screens/the-whatsapp-inbox-puts-the-newest-first.test.tsx` (the sender's row moves up at once), `…/the-whatsapp-inbox-keeps-the-24-hour-rule.test.tsx` (a refusal closes the window on the open thread), `src/lib/exposure.test.ts` (drafts stay in memory).
- migration: no · money/stock/customer-data: no (screen only).

---

<a id="a-085"></a>
## A-085 — «رسائل اللاندينج»: one reply box for every conversation — what was typed for one customer sits under the next one and is sent to him

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Order intake doors: WhatsApp, landing chats, Telegram, Zaki Pages, API v1 |
| Class | draft-loss |
| Proof | failing test |
| Closed by | [F-28](../02-fix-plan.md#f-28) |
| Found as | `intake-02` |

**Where**

- `src/components/screens/LandingChatsScreen.tsx:93` `const [composing, setComposing] = useState('');` — one for the screen
- `:194-204` `open` — sets the thread, clears lines and the error, never touches `composing`
- `:206-225` `send` — `POST /api/landing-chats/${selectedId}/messages` with what is in the box; after the await `setComposing('')` (214), `setSelected((s) => (s ? { ...s, botPaused: true } : s))` (215), `setLines((prev) => … [...prev, d.message])` (217) with no check that the same thread is still open (the reader has one: `:148` `if (selectedIdRef.current !== id) return;`)
- `:418-432` the textarea and `IconButton label="إرسال"`
- server: `src/lib/inbox/landing-threads.ts:96-130` `replyAsStaff` — a staff reply writes the `BOT_PAUSED` line and pauses that thread's bot

**What happens**

she types an answer for customer A and opens customer B: the text is still in the box under B's thread; «إرسال» or Enter sends it to B and B's bot is paused («بيد الموظفين»). If she switches during a send, A's line is appended to B's thread on screen and what she typed for B is wiped.

**What should happen**

a draft belongs to the conversation it was typed in — the rule the WhatsApp inbox states (`WhatsAppInboxScreen.tsx:122-126`).

**Steps to reproduce**

1. `whatsapp.view` + `whatsapp.send`, open «رسائل اللاندينج» (`/growth/landing-chats`), open the first conversation, type «طلبك بيوصل بكرا على شارع الجامعة» in «اكتب رسالة... (بيوقف البوت بهالمحادثة)». Do not send.
2. Press the second conversation. The box still holds the text.
3. Press «إرسال» → `POST /api/landing-chats/<second>/messages {"text":"طلبك بيوصل بكرا على شارع الجامعة"}`; the second customer reads it under «فريق الدعم» and his bot stops until «رجّع للبوت».

**Proof**

test-proof — [`intake/a-landing-chat-reply-stays-with-the-conversation-it-was-typed-in.test.tsx.md`](../proofs/intake/a-landing-chat-reply-stays-with-the-conversation-it-was-typed-in.test.tsx.md), 2 failed:
```
FAIL a reply typed for one customer > is not in the box under the next customer’s thread
     AssertionError: expected 'طلبك بيوصل بكرا على شارع الجامعة' to be ''                                 (:65)
FAIL a reply typed for one customer > and «إرسال» in the next customer’s thread does not send it to him
     AssertionError: expected [ 'طلبك بيوصل بكرا على شارع الجامعة' ] to not include 'طلبك بيوصل بكرا على شارع الجامعة'   (:77)
```

**Who is hurt**

customer (receives another customer's delivery details; his bot goes silent) · girls (the reply never reached the customer it was written for, and nothing says so).

**Confidence** — high (deterministic; steps 1–3 need no timing). The text is visible in the box, so it takes a press without reading.

**Backlog** — none found.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-28](../02-fix-plan.md#f-28))

- rule: one draft per thread, in memory; the answer of a send is written only into its own thread.
- code: `LandingChatsScreen.tsx` — `draftsRef: Record<threadId, string>`; `open(t)` shows `draftsRef.current[t.id] ?? ''`; `send` captures `const id = selectedId`, clears the draft by id, and touches `lines` / `selected` / the box only `if (selectedIdRef.current === id)`.
- tests that must fail before and pass after: the file above.
- risk: none on the server; drafts must not go to browser storage (`src/lib/exposure.test.ts`).
- migration: no · money/stock/customer-data: no.

---

<a id="a-086"></a>
## A-086 — Zaki Pages order door: the cart's automatic order is ended «الزبون طلب بنفسه» BEFORE the customer's own order is taken — a refusal after the form leaves no order

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Order intake doors: WhatsApp, landing chats, Telegram, Zaki Pages, API v1 |
| Class | logic |
| Proof | failing test |
| Closed by | [F-29](../02-fix-plan.md#f-29) |
| Found as | `intake-03` |

**Where**

- `src/lib/v1/landing-door.ts:467-484` — comment «…ended first — only when this order passes the door's own form, so a typo the visitor is about to fix does not cost the queue its order», then `if (replaced.length > 0 && (await passesTheForm(store, raw))) stoodDown = await standDownCartOrders(companyId, replaced);`
- `:545-550` `passesTheForm` — `buildPublicOrderSchema({…}).safeParse(raw).success`, nothing else
- `:512-513` `const result = await createPublicOrder(surface, raw); if (!result.ok) return result;` — by now the automatic order is already ended
- refusals of `src/lib/public-order.ts` that come AFTER the schema: `:442-445` a field the shop made «إلزامي» left blank · `:447-450` phone length · `:479-485` `resolvePublicLines` not ok (`:160`, `:164` `{ offerId: 'يرجى اختيار أحد العروض.' }`) · `:506-508` goods worth nothing · `:516-518` blocked number · `:521-531` the five-minute slot
- `src/lib/cart-order-stand-down.ts:86-105` `standDownCartOrders` → `endOrder({ … endAs: 'REJECTED', reason: 'DUPLICATE_ORDER', rejectionNote: CUSTOMER_ORDERED_HIMSELF_AR, … })`; `:108-118` the cart's history line
- `landing-door.ts:521-525` `cartsRecoveredBy` runs only when THIS call stood an order down

**What happens**

a visitor whose cart became an order sends the page's form. The body passes the schema, the engine refuses it (an `offerId` that is no longer on sale; a second number the shop made «إلزامي» and the page did not send). The door answers 400 — and the automatic order has already left the queue as REJECTED · `DUPLICATE_ORDER` · «الزبون طلب بنفسه». No order of his exists; the cart's history reads «الطلب التلقائي <رقم> انلغى — الزبون طلب بنفسه» (`AbandonedCartDetailScreen.tsx:81-82`). When he corrects and sends again, this door does not mark the cart recovered (nothing is stood down in that call).

**What should happen**

the sentence the code gives and a repository test pins for the schema case — `src/lib/a-cart-with-a-name-becomes-an-order.test.ts:576` «a body that does not pass the form leaves the automatic order as it is — the visitor fixes it and sends again»: the automatic order is ended only when his own order is really taken.

**Steps to reproduce**

(HTTP, a landing key with `orders.create`; «حوّل السلات تلقائيًا لطلبات» on) 1. `POST /api/v1/landing/abandoned-carts` — a cart with name «زبون تجريبي», phone 0790000001, a product → the cart becomes a NEW order in the confirmation queue.
2. `POST /api/v1/landing/orders` — the same phone and product, `"offerId":"<an offer stopped since the page was drawn>"` (or a store whose «الدفع» requires the second number and a body with `alt_phone` empty).
3. Answer 400 `fieldErrors: { offerId: "يرجى اختيار أحد العروض." }` (or `{ alt_phone: "اكتب رقم هاتف بديل" }`).
4. The automatic order is REJECTED · `DUPLICATE_ORDER` · «الزبون طلب بنفسه»; no other order for the customer.

**Proof**

test-proof — [`intake/a-refused-landing-order-leaves-the-cart-order-in-the-queue.test.ts.md`](../proofs/intake/a-refused-landing-order-leaves-the-cart-order-in-the-queue.test.ts.md) (the harness of the repository's own cart test), 2 failed | 1 passed:
```
pass CONTROL: the same body with a live offer is taken, and only then is the automatic order ended
FAIL an offer that is no longer on sale: the order is refused, so the automatic order stays NEW in the queue
     AssertionError: expected "vi.fn()" to not be called at all, but actually been called 1 times          (:303)
     1st vi.fn() call: { "by": { "name": "النظام (سلة مهجورة)", … }, "door": "CONFIRMATION", "endAs": "REJECTED",
       "expectedVersion": 1, "kind": "CANCEL", "logNote": "النظام (سلة مهجورة): الزبون طلب بنفسه",
       "reason": "DUPLICATE_ORDER", "rejectionNote": "الزبون طلب بنفسه", … }
FAIL a field the shop made «إلزامي» left blank: the order is refused, so the automatic order stays NEW in the queue
     AssertionError: expected "vi.fn()" to not be called at all, but actually been called 1 times          (:318)
```

**Who is hurt**

owner / money (a lead with a name and a number is closed as a duplicate of an order that does not exist; nobody calls him) · supervisor (a «مكرر» that is not one; the cart points at a dead order).

**Confidence** — high for the behaviour; medium for how often — the page must send what the engine refuses after the schema. A count of 400 answers of `POST /api/v1/landing/orders` carrying `fieldErrors.offerId` or a required field, beside orders ended «الزبون طلب بنفسه» with no later order for the same phone, would settle it.

**Backlog** — none found.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-29](../02-fix-plan.md#f-29))

- rule: stand the automatic order down only when the engine will take (or has taken) the customer's order.
- code, smallest: replace `passesTheForm` by a dry run of the engine's own refusals — one function exported from `public-order.ts` that runs the schema AND the post-schema checks (`blankRequired`, phone length, `resolvePublicLines`, the zero-subtotal rule, `isBlocked`, a read of the slot) and writes nothing; `takeLandingOrder` asks it before `standDownCartOrders`. Alternative: stand down AFTER `createPublicOrder` succeeded — then the two orders coexist for a moment and `handleIntakeDuplicates` (called inside the engine) would see the automatic order as a twin; needs its own look.
- tests that must fail before and pass after: the file above; `a-cart-with-a-name-becomes-an-order.test.ts` (:510, :549, :568, :576, :584) protects the rest.
- risk: the path in front of order creation (fixed blocker «order creation changed» — the owner's yes); contract oms-lp.v1 answers do not change.
- migration: no · money: no arithmetic · stock: no (a NEW order holds none) · customer-data: no.

---

<a id="a-087"></a>
## A-087 — the bot's «clear yes» reads a refusal, a cancel request, a «later» and a question as yes

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Order intake doors: WhatsApp, landing chats, Telegram, Zaki Pages, API v1 |
| Class | logic |
| Proof | failing test |
| Closed by | [F-30](../02-fix-plan.md#f-30) |
| Found as | `intake-04` |

**Where**

- `src/lib/whatsapp/bot/words.ts:22-31`
  ```ts
  const NO = /(^| )(لا|لأ|لاء|مو|مش|ما بدي|مابدي)( |$)/;
  const YES = /(^| )(اي|ايه|ايوه|ايوا|اكيد|نعم|تمام|موافق|موافقه|اكد|اكدو|اكدولي|اكدلي|اكديه|ابعت|ابعتو|ابعتوه|ابعتيه|ماشي|يلا|اوكي|اوك|ok|okay|yes|صح|صحيح|مزبوط|ثبت|ثبتو|ثبتي)( |$)/;
  export function explicitYes(text: string): boolean {
    const t = norm(text);
    return !!t && YES.test(t) && !AMBIGUOUS.test(t) && !BUT.test(t) && !NO.test(t);
  }
  ```
  `norm` (`:9-20`) turns «؟» into a space, so a question reads like a statement; «أي» (which) folds to «اي» (yes).
- `src/lib/whatsapp/bot/tools.ts:94-109` — the whole gate: `ctx.amountSaid(o.cod)` (99) · `!said(ctx.customerText, v.customer_words!) || !explicitYes(ctx.lastCustomerText)` (102) → `door.confirm(v.order_number!)` (105); `said` is a substring test (`words.ts:34-37`)
- `src/lib/whatsapp/bot/prompt.ts:86` — the tool tells the model «The system checks the customer's latest message and refuses anything that is not a clear yes.»
- `src/lib/whatsapp/bot/engine.ts:284-290` `amountSaid` — any bot message after `botChangedAt` (epoch 0 when the bot changed nothing, `:273`) and before the pending lines that mentions the amount

**What happens**

`explicitYes` answers TRUE for: «ماني موافق» · «مني موافقة على هالسعر» · «العنوان مانو صحيح» · «السعر مانو مزبوط» · «ما عاد بدي الطلب تمام؟» · «خلص الغو الطلب تمام؟» · «بدي كنسل الطلب ماشي» · «الغيه اوكي» · «ok cancel» · «بطلت بدي ياه تمام» · «تمام بحكيكم بكرا» · «ماشي بخبركم» · «اوكي استنو شوي» · «تمام برد عليكم المسا» · «أي عرض أحسن؟» · «أي ساعة بتوصلو؟» · «السعر مع التوصيل صح؟» · «يعني الدفع عند الاستلام اكيد؟». When the model proposes `confirm_order` on such a message and quotes one word of it, the door is asked and the order is CONFIRMED; the bot has no tool to undo it.

**What should happen**

the owner's decision of 2026-11-26 (AGENTS.md): «the bot confirms an order on the customer's own clear yes … the yes is read by code (`words.ts`), the model only proposes». A negation in the customer's dialect, a request to cancel, a «later» and a question are not a clear yes.

**Steps to reproduce**

1. Bot on («الربط» `/settings/links` → «بوت الطلبات على واتساب» → «البوت شغّال»); a customer with a NEW order writes; the bot sends the summary with the amount and asks to confirm.
2. The customer answers «ماني موافق» (or «تمام بحكيكم بكرا», or «السعر مع التوصيل صح؟»).
3. The model calls `confirm_order { order_number, customer_words: "موافق" }` — amount said, the quoted word is in the message, `explicitYes` is true → `door.confirm` → CONFIRMED.

**Proof**

test-proof, two files.
[`intake/a-clear-yes-is-not-a-refusal-a-question-or-a-later.test.ts.md`](../proofs/intake/a-clear-yes-is-not-a-refusal-a-question-or-a-later.test.ts.md) (pure `explicitYes`) — 18 failed | 7 passed. Every failure is `AssertionError: expected true to be false`: the five «ماني / مني / مانو / ما عاد» lines (:25), the five cancel lines (:31), the four «later» lines (:37), the four questions (:43). Controls pass: «إي أكدولي الطلب», «تمام ابعتوه», «اكيد» are yes; «مش موافق», «لا مو تمام», «إي بس بدي غيّر العنوان», «يمكن» are not.
[`intake/the-whole-gate-does-not-confirm-on-a-refusal-the-model-misread.test.ts.md`](../proofs/intake/the-whole-gate-does-not-confirm-on-a-refusal-the-model-misread.test.ts.md) (the real `converse`, scripted model, fake door, amount said) — 5 failed | 2 passed:
```
pass CONTROL: «إي أكدولي الطلب» confirms once
pass CONTROL: «مش موافق» does not confirm (the word the list knows)
FAIL «ماني موافق» does not confirm, even when the model quotes «موافق» from it
FAIL «السعر مانو مزبوط» does not confirm, even when the model quotes «مزبوط» from it
FAIL «خلص الغو الطلب تمام؟» does not confirm, even when the model quotes «تمام» from it
FAIL «تمام بحكيكم بكرا» does not confirm, even when the model quotes «تمام» from it
FAIL «السعر مع التوصيل صح؟» does not confirm, even when the model quotes «صح» from it
     AssertionError: expected 1 to be +0                                                                  (:96)
```
None of these sentences is pinned by `src/lib/whatsapp/bot/words.test.ts` (it pins «يمكن», «خليني فكر», «بعدين», «إن شاء الله», «إي بس بدي غيّر العنوان», «لا», «مش متأكد», «تمام لكن مو هلق», «شو السعر؟» as not-yes).

**Who is hurt**

customer (an order he refused or only asked about is confirmed and prepared) · stock (reserved for it) · girls (a confirmed order to take back by hand) · owner (System 7 hears `order.confirmed`).

**Confidence** — high that the code gate lets these through (tests); medium on frequency — the model must first propose the confirmation, and it is told the system will check. The trace of real turns (the message each `confirm_order` was proposed on) would settle it.

**Backlog** — none found.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-30](../02-fix-plan.md#f-30))

- rule: a clear yes is agreement and nothing else. Refuse when the message carries a negation of the dialect («ماني · مني · مانو · مانا · مالو · ما عاد · بطلت», «ما» + verb), a cancel word («الغ… · كنسل · cancel»), a «later» («بكرا · بعد شوي · استنو · بحكيكم · بخبركم · برد عليكم»), or ends with a question mark (read on the raw text, before `norm` drops it); read «اي» as yes only alone or beside another yes word. Whitelist or longer blacklist: «قرار لأحمد» 2.
- code: `src/lib/whatsapp/bot/words.ts` only. `tools.ts` and `order-door.ts` do not change.
- tests that must fail before and pass after: the two files above; `words.test.ts` and `the-bot-confirms-only-on-a-clear-yes.test.ts` stay green.
- risk: a real yes worded unusually is not confirmed — the bot asks again or hands over (the safe side). The same list was ported from Zaki Pages' `chat-words.ts` (`words.ts:4`) — another repository, not fixed by this.
- migration: no · money: no · stock: indirectly (a confirmation reserves) · customer-data: no.

---

<a id="a-088"></a>
## A-088 — an inbound order message the database could not store is called a «duplicate», answered 200, and is gone

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Order intake doors: WhatsApp, landing chats, Telegram, Zaki Pages, API v1 |
| Class | logic |
| Proof | failing test |
| Closed by | [F-31](../02-fix-plan.md#f-31) |
| Found as | `intake-05` |

**Where**

- `src/lib/telegram/inbound.ts:135-157`
  ```ts
  // ── Idempotency: unique(companyId, chatId, messageId) is the source of truth ──
  try { message = await db.telegramMessage.create({ … }); }
  catch {
    // Unique violation → duplicate webhook delivery; no second order, ever.
    return { handled: true, status: 'DUPLICATE' };
  }
  ```
- `src/app/api/webhooks/telegram/route.ts:46-54` — only a THROWN error answers 500 («Telegram retries on 5xx (idempotency protects us)»); here nothing is thrown → `200 { received: true }`
- the same shape for WhatsApp: `src/lib/whatsapp/inbound.ts:142-173` — `catch { // Unique violation race → duplicate webhook delivery, safe to skip  result.skipped++; continue; }`; `src/app/api/webhooks/whatsapp/route.ts:84-90` answers 500 only on a throw («Meta will retry on 500 anyway»). The ordinary repeat is already handled by the pre-check at `inbound.ts:112-118`, so that `catch` is reached mostly by errors that are NOT duplicates.

**What happens**

any failure of that one insert — a pool timeout (P2024), a connection dropped between two statements, a deadlock, a value the column refuses — is treated as «already delivered». The sender is told «received» and never sends it again. No row, so nothing under «للمراجعة» in «طلبات تلجرام»; no log line; no job re-reads the group.

**What should happen**

only a unique violation (P2002) is a duplicate. Anything else makes the sender deliver again (5xx — the unique index makes the second delivery safe) or leaves a row somebody sees.

**Steps to reproduce**

1. A seller posts an order message in the connected Telegram group at a moment the insert fails (pool exhausted during a busy import, a database restart).
2. `POST /api/webhooks/telegram` → 200 `{"received":true}`.
3. `/growth/telegram/orders`: nothing under «للمراجعة», «صارت طلبات», «متجاهلة» or «الكل». The order is never made.

**Proof**

test-proof (the real route and the real `processTelegramUpdate`; the insert rejects with P2024) — [`intake/a-telegram-order-the-database-could-not-store-is-not-called-a-duplicate.test.ts.md`](../proofs/intake/a-telegram-order-the-database-could-not-store-is-not-called-a-duplicate.test.ts.md), 1 failed | 1 passed:
```
pass CONTROL: a unique violation IS a repeated delivery — 200, nothing more to do
FAIL a pool timeout is NOT a repeated delivery — Telegram is told to send it again (5xx), not «received»
     AssertionError: expected 200 to be greater than or equal to 500                                      (:59)
```
WhatsApp half: code-proof (the quoted lines).

**Who is hurt**

owner / money (an order written in the group never reaches the queue) · customer (a WhatsApp message nobody ever sees).

**Confidence** — high for the behaviour. The frequency is that of a failed insert at exactly that line (the read just before it having succeeded) — nothing counts it today.

**Backlog** — none found.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-31](../02-fix-plan.md#f-31))

- rule: `catch (e) { if (the error is P2002) → duplicate; else throw e; }`.
- code: `src/lib/telegram/inbound.ts:154-157` and `src/lib/whatsapp/inbound.ts:169-173`; both routes already answer 500 on a throw. A permanent error (a value the column refuses) must not make the sender retry for ever: log its code and answer 200 only for those.
- tests that must fail before and pass after: the file above, plus its twin for the WhatsApp webhook (to write with the fix).
- risk: Meta redelivers the whole batch — stored messages are skipped by the pre-check; Telegram's redelivery is absorbed by the unique index. Existing: `src/lib/telegram/labeled-door.test.ts`, `src/lib/whatsapp/inbound.test.ts`.
- migration: no · money/stock/customer-data: no.

---

<a id="a-089"></a>
## A-089 — the open WhatsApp conversation never refreshes by itself: a customer's new message is not drawn until she presses the row again

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Order intake doors: WhatsApp, landing chats, Telegram, Zaki Pages, API v1 |
| Class | frontend (stale screen) |
| Proof | failing test |
| Closed by | [F-28](../02-fix-plan.md#f-28) |
| Found as | `intake-06` |

**Where**

- `src/components/screens/WhatsAppInboxScreen.tsx:283-291` the tick: `loadConversations(true); if (selectedIdRef.current) loadMessages(selectedIdRef.current, true);`
- `:163-165` `loadConversations` — `if (inFlightRef.current) return; inFlightRef.current = true;` (raised before its first await, lowered in `finally` at 191)
- `:201-203` `loadMessages` — `if (silent && inFlightRef.current) return;` — the same flag, so the silent read of the thread returns at once on every tick
- `:274-282` the screen's own comment: «It refreshes TWO things: the list, and the conversation that is open. A list that updates while the thread under it does not is the same staleness wearing a fresher list.»

**What happens**

the list (previews, unread numbers) updates every 5–15 seconds; the open thread is read once, when its row is pressed. A message the customer sends after that, the bot's answers and the delivery ticks are not drawn; the unread badge appears on the row of the conversation she is looking at (`markRead` is only called from `loadMessages`).

**What should happen**

what the comment says — both, on every tick.

**Steps to reproduce**

1. Open «صندوق الواتساب», press a conversation, leave it open. 2. The customer sends «بدي غيّر العنوان لو سمحتي». 3. The row shows the new preview and an unread badge; the thread does not show the message until the row is pressed again.

**Proof**

test-proof — [`intake/the-open-thread-is-asked-for-news-on-every-tick.test.tsx.md`](../proofs/intake/the-open-thread-is-asked-for-news-on-every-tick.test.tsx.md) (the screen's own tick, taken from a double of `useLiveRefresh`, fired three times), 1 failed:
```
FAIL a conversation is open and the live refresh ticks > the tick asks the server for the open thread again, and a message the customer just sent is drawn
     AssertionError: expected 1 to be greater than 1                                                      (:83)
```
The assertion before it passes (the list was asked on each of the three ticks); the thread was read once.

**Who is hurt**

girls (answering without the customer's latest words; not seeing what the bot said) · customer (his message sits unseen in an open conversation) · and it removes the only thing that would correct the wrong head of A-084.

**Confidence** — high.

**Backlog** — RV368 («عيب حقيقي بصندوق واتساب … المانع: قرار مالك (حمل مقابل تحديث)؛ ما انلمس») — open, held for the owner.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-28](../02-fix-plan.md#f-28))

- rule: the two reads do not share a busy flag.
- code: a second ref for the thread in `loadMessages`; the silent read already asks only for what changed (`?since=<latest stamp>`, `:206-207`).
- tests that must fail before and pass after: the file above.
- risk: one more request per tick per open inbox — the reason the item is held («إصلاحه بيضاعف الأسئلة»; `src/lib/inbox-pace.ts`: each poll re-reads the session, 7 to 10 queries). `src/lib/inbox-pace.test.ts` holds the 5 → 15 seconds rule.
- migration: no · money/stock/customer-data: no.

---

<a id="a-090"></a>
## A-090 — the bot confirms on the older «yes» when the customer wrote again while the model was thinking

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Order intake doors: WhatsApp, landing chats, Telegram, Zaki Pages, API v1 |
| Class | race |
| Proof | failing test |
| Closed by | [F-30](../02-fix-plan.md#f-30) |
| Found as | `intake-07` |

**Where**

- `src/lib/whatsapp/bot/engine.ts:246-257` — the turn reads the thread ONCE (`pending` = what the customer wrote since anything left this side)
- `:282-283` `customerText: lines.join('\n')`, `lastCustomerText: lines[lines.length - 1] ?? ''` — fixed for the whole turn
- `src/lib/whatsapp/bot/tools.ts:102-105` — the yes is judged on that snapshot, then `door.confirm(…)`; neither `tools.ts` nor `order-door.ts` reads the conversation again (no reference to the thread or to the pause in either file)
- `engine.ts:347-356` — the message that arrived meanwhile gets ONE MORE turn, after the order is already confirmed; the bot has no tool to take a confirmation back

**What happens**

customer: «إي أكدولي الطلب». During the model call the customer adds «لا استنو، بدي غيّر العرض». The model, which never saw the second line, proposes the confirmation; the gate reads the first line as the «latest»; the order is confirmed at the old offer. By the same code path (code-proof only, not in the test): a person's reply that pauses the bot during the turn stops the bot's message (`engine.ts:306-308`, `BOT_PAUSED`) but not an order write proposed in that turn.

**What should happen**

«the customer's latest message» is the latest at the moment the order is written.

**Steps to reproduce**

1. Bot on; NEW order; the bot wrote the amount and asked to confirm. 2. The customer sends «إي أكدولي الطلب»; after the debounce the turn starts. 3. While the model's request is in flight the customer sends «لا استنو، بدي غيّر العرض». 4. The model answers `confirm_order`; the order is CONFIRMED.

**Proof**

test-proof — [`intake/a-word-that-arrives-while-the-bot-thinks-is-read-before-it-confirms.test.ts.md`](../proofs/intake/a-word-that-arrives-while-the-bot-thinks-is-read-before-it-confirms.test.ts.md) (one real `runBotTurn` over the harness of `the-bot-turn-stops-instead-of-spamming.test.ts`; the second line enters the fake thread while the scripted model «thinks»), 1 failed | 1 passed:
```
pass CONTROL: nothing arrives meanwhile — the order is confirmed once
FAIL «لا استنو، بدي غيّر العرض» is in the database before the order is written — the order is NOT confirmed on the older yes
     AssertionError: expected "vi.fn()" to not be called at all, but actually been called 1 times — 1st call: [ "A-1001" ]   (:163)
```

**Who is hurt**

customer (confirmed at what he had just asked to change) · girls (un-confirm and redo by hand) · stock (reserved for the wrong bundle).

**Confidence** — high for the behaviour; the window is the model's latency (seconds).

**Backlog** — none found.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-30](../02-fix-plan.md#f-30))

- rule: before `door.confirm` (and before a change of offer or address) the newest inbound message of the conversation must still be the last one this turn read, and the bot must not be paused; otherwise the tool answers «the customer wrote again» and the next pass reads everything.
- code: `engine.ts` — add `stillLatest()` to the tool context (one `findFirst` of the newest INBOUND non-reaction id compared with `pending[pending.length - 1].id`, plus `botPaused`); `tools.ts` — call it right before each write; the practice door passes `async () => true`.
- tests that must fail before and pass after: the file above; `the-bot-confirms-only-on-a-clear-yes.test.ts` needs the new context field.
- risk: one extra read per write. migration: no · stock: indirectly · customer-data: no.

---

<a id="a-091"></a>
## A-091 — `Idempotency-Key` at `/api/v1`: a retry after the answer could not be stored makes a second order; a claim left by a stopped process blocks its key for ever

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Order intake doors: WhatsApp, landing chats, Telegram, Zaki Pages, API v1 |
| Class | race |
| Proof | failing test |
| Closed by | [F-40](../02-fix-plan.md#f-40) |
| Found as | `intake-08` |

**Where**

- `src/app/api/v1/orders/route.ts:83-121` — `claimIdempotency` (83) → `createSystemOrder` (87) → `await rememberIdempotency(caller.companyId, key, 201, answer); claimed = null;` (106-107); catch: `if (claimed) await releaseIdempotency(claimed.companyId, claimed.key);` (120). Its comment (117-118): «`claimed` is cleared the moment the answer is stored, so this never deletes a key that has a real answer behind it» — but when `rememberIdempotency` itself throws, the ORDER exists, `claimed` is still set, and the key is given back.
- `src/lib/v1/idempotency.ts:182-186` `releaseIdempotency` — `deleteMany({ where: { companyId, key, status: 0 } })`
- the same lines in 14 write doors (`grep -rl releaseIdempotency src/app/api/v1` → 14), e.g. `v1/landing/orders/route.ts:43-61`, `v1/landing/orders/[orderNumber]/confirm/route.ts:50-66`, `v1/orders/[id]/cancel/route.ts:45-62`. The door where a repeat is a second ORDER is `POST /api/v1/orders`; `POST /api/v1/landing/orders` is covered for five minutes by the in-memory slot (`public-order.ts:521-531`) while the process lives.
- the stranded claim: `idempotency.ts:139-145` — a row with `status: 0` answers 409 `IDEMPOTENCY_IN_PROGRESS` to every retry; nothing removes it (the only other writer of the table, `v1/notify.ts:115`, deletes its own keys); the model has no expiry (`prisma/schema.prisma:4668-4686`)
- nothing else stops the twin, by design: `prisma/schema.prisma:1086-1090` «`externalRef` … is not what makes a retry safe — `IdempotencyRecord` is — so it carries no unique index»

**What happens**

(a) the order is committed, the one update that records its answer fails, the caller gets a 500 and retries with the same key — a second order is created. (b) a process stopped between the claim and the answer (a redeploy, a crash) leaves `status: 0`; the caller can never use that key again and never learns whether its order was made.

**What should happen**

the file's own first line — «THE SAME REQUEST, SENT TWICE, IS ONE ORDER» (it names «a socket times out after the write landed») — also when the failure is after the write; and a claim that outlived its request ends.

**Steps to reproduce**

(a) 1. `POST /api/v1/orders`, `Idempotency-Key: K`, a valid body → the order is written, storing the answer fails → 500. 2. The same request again → 201, a second order with another number.
(b) 1. The same request while the app is restarted after the claim → the connection drops. 2. Every retry with K → 409 `IDEMPOTENCY_IN_PROGRESS`, for ever.

**Proof**

(a) test-proof — [`intake/a-retry-with-the-same-key-never-makes-a-second-order.test.ts.md`](../proofs/intake/a-retry-with-the-same-key-never-makes-a-second-order.test.ts.md) (the real `idempotency.ts` over an in-memory table whose `update` fails once), 1 failed | 1 passed:
```
pass CONTROL: after a clean first answer the retry replays it and makes no second order
FAIL after the order was made but its answer could not be stored, the retry still makes no second order
     AssertionError: expected 2 to be 1                                                                    (:91)
```
(b) code-proof — the quoted lines. `src/lib/v1/one-key-is-one-order.test.ts` pins neither case.

**Who is hurt**

owner / money (two orders for one customer from the system that answers customers) · System 7 (an order it can never place or learn about).

**Confidence** — high for (a) (test) and (b) (no code path clears a `status: 0` row). Low frequency: (a) needs a database error between two statements, (b) a restart in the middle of a request — every «Redeploy» is one.

**Backlog** — none found (RV2521 is about the notify keys only).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-40](../02-fix-plan.md#f-40))

- rule: «order committed» and «answer stored» are one fact.
- code: store the answer in the order's own transaction (`createSystemOrder` / `createPublicOrder` take `{ companyId, key }` and write `status: 201, response` inside `tx`), or at least never release once the work has returned. Then a `status: 0` row older than a few minutes is provably a request that never committed, and `claimIdempotency` may take it over instead of answering 409.
- tests that must fail before and pass after: the file above, plus one for the stale claim.
- risk: order creation (fixed blocker — the owner's yes); the published answers do not change. `one-key-is-one-order.test.ts` and each door's own tests protect the replay and the conflict.
- migration: no (the row already has `status`, `response`, `createdAt`) · money/stock/customer-data: no.

---

<a id="a-092"></a>
## A-092 — the systems door takes an order whose goods are worth nothing

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Order intake doors: WhatsApp, landing chats, Telegram, Zaki Pages, API v1 |
| Class | money |
| Proof | failing test |
| Closed by | [F-11](../02-fix-plan.md#f-11) |
| Found as | `intake-09` |

**Where**

- `src/lib/v1/order-intake.ts:333-336` — products read with `status: 'ACTIVE'`, no price condition
- `:253-260` `priceLines` — with no offer for that quantity (`:245-246` `offers.find((o) => o.quantity === want.quantity)`), `unitPrice: product.basePrice`
- `:454-462` `computeCod(…)` — and no refusal when the goods come to nothing
- the rule the public door holds: `src/lib/public-order.ts:488-508` «AN ORDER WORTH NOTHING IS NOT AN ORDER — refused before anything is taken … a parcel that ships and a courier who collects nothing» → `if (money.subtotal <= 0) return { ok: false, status: 400, body: { error: 'هذا المنتج غير متاح للطلب حاليًا' } };`
- a product at 0 exists by design: `src/app/api/products/route.ts:246` `let resolvedBasePrice = 0;` · `src/lib/product-base-price.ts` «Zero is allowed … a sample, a gift or a price not set yet»; the storefront asks `basePrice: { gt: 0 }` (`public/stores/[store]/orders/route.ts:125`); the systems catalogue lists it (`src/app/api/v1/products/route.ts:64`, `:106`)

**What happens**

`POST /api/v1/orders` for an ACTIVE product whose base price is 0 (never set, or priced only through its offers) with a quantity that matches no offer writes a NEW order with goods at 0.

**What should happen**

the same refusal as the public door, before anything is written.

**Steps to reproduce**

1. A product ACTIVE, base price not set, no offer for quantity 2. 2. `POST /api/v1/orders` `{ items: [{ product_code, quantity: 2 }], customer: {…} }`, key scope `orders.create`. 3. 201, `totals.subtotal` 0; the order is in the confirmation queue.

**Proof**

test-proof — [`intake/an-order-worth-nothing-is-not-taken-at-the-systems-door.test.ts.md`](../proofs/intake/an-order-worth-nothing-is-not-taken-at-the-systems-door.test.ts.md) (the harness of `src/lib/v1/a-bundle-above-its-base-is-still-honoured.test.ts`), 1 failed | 1 passed:
```
pass CONTROL: a product at 10 is taken, for 20
FAIL an ACTIVE product whose base price is 0 and has no offer: refused, and no order is written
     AssertionError: expected { taken: true, total: +0 } to deeply equal { taken: false, total: null }      (:116)
```

**Who is hurt**

money (a parcel confirmed and shipped for nothing if the girl does not notice the 0) · girls (an order to refuse by hand).

**Confidence** — high for the behaviour; it needs an ACTIVE product at 0 reachable by a system key.

**Backlog** — none found.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-11](../02-fix-plan.md#f-11))

- rule: one zero-value refusal at every outside door.
- code: `createSystemOrder` — after `computeCod`, `if (cod.subtotal <= 0) throw new V1Fault(422, V1_CODE.PRODUCT_UNKNOWN, 'One or more product_code values are not on sale')` (the code and sentence already used at `:366`, so the envelope's list does not grow).
- tests that must fail before and pass after: the file above; `the-systems-door.test.ts` and `a-bundle-above-its-base-is-still-honoured.test.ts` protect the priced cases.
- risk: order creation (fixed blocker — the owner's yes); System 7 receives a 422 where it received a 201.
- migration: no · money: yes (a refusal; no arithmetic changes) · stock/customer-data: no.

---

<a id="a-093"></a>
## A-093 — when the server cannot read the visitor's address, all visitors of the public order doors are ONE visitor: ten orders in ten minutes for everybody

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Order intake doors: WhatsApp, landing chats, Telegram, Zaki Pages, API v1 |
| Class | logic (deploy-dependent) |
| Proof | failing test |
| Closed by | [F-40](../02-fix-plan.md#f-40) |
| Found as | `intake-11` |

**Where**

- `src/lib/rate-limit.ts:201-209` `getClientIp` — `if (process.env.TRUST_PROXY !== 'true') return UNKNOWN_IP;` (`'local'`), also when the forwarded chain is missing, shorter than `TRUST_PROXY_HOPS` or unreadable. Its comment (`:181-186`) calls the shared bucket «a deliberate SAFE default».
- `src/app/api/public/landing-pages/[slug]/orders/route.ts:46-53` `rateLimit(\`lp_order:${ip}\`, 10, 10 * 60_000)` — counted before the body is read
- `public/stores/[store]/products/[sku]/orders/route.ts:46-47` `store_order:${ip}` · `public/stores/[store]/orders/route.ts:67-68` `store_cart_order:${ip}` — the same 10 per 10 minutes · `public/stores/[store]/track/route.ts:62-63` `track_ip:${ip}` 20 per 10 minutes
- doors that already treat the unknown address apart: `public/lp-view/route.ts:55-58`, `public/verify-barcode/[id]/route.ts:36-41`; pinned for the add-on doors: `src/app/api/public/the-token-comes-before-the-counter.test.ts:101` «with no address to tell visitors apart, no stranger can use the shared bucket as a switch»
- nothing warns: `src/lib/boot-alarms.ts` speaks only of the encryption key; `docker-compose.yml:48` `TRUST_PROXY: ${TRUST_PROXY:-}` (empty unless set)

**What happens**

with the setting missing or the hop count wrong, the eleventh order of any ten minutes — any visitor, any page — is answered 429 «محاولات كثيرة جدًا. أعد المحاولة بعد N ثانية»; ten junk requests from anybody close the door for everyone for ten minutes. `/api/v1/landing/orders` is not affected.

**What should happen**

an unknown address is not a visitor: no per-address ceiling for it at the order doors (a wide per-page one, as `lp-view` does), and a start with public doors and no `TRUST_PROXY` says so in the log.

**Steps to reproduce**

1. Run without `TRUST_PROXY=true`. 2. Eleven different customers order from landing pages within ten minutes. 3. The eleventh gets 429 and no order is written.

**Proof**

test-proof — [`intake/eleven-visitors-are-not-one-visitor-when-no-address-is-known.test.ts.md`](../proofs/intake/eleven-visitors-are-not-one-visitor-when-no-address-is-known.test.ts.md) (the real route and limiter; eleven different phones and forwarded addresses), 1 failed:
```
FAIL the eleventh visitor’s order is taken like the first ten
     AssertionError: expected [ 200, 200, 200, 200, 200, 200, …(5) ] to deeply equal [ 200, … ]   — last entry: expected 200, received 429   (:55)
```

**Who is hurt**

customer and money (orders refused on a busy day; the page shows «try later») · owner (no log, no number).

**Confidence** — high for the code. Whether production is in this state is unknown to me: `docs/ops/PRE-DEPLOY-30-10.md:144` tells the deployer to set it. The values of `TRUST_PROXY` / `TRUST_PROXY_HOPS` in Coolify settle it.

**Backlog** — RV327 · RV1266 · RV2489 (the setting and the shared bucket at other doors); the effect on the order doors and the missing alarm: none found.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-40](../02-fix-plan.md#f-40))

- rule: per-address limits apply only to a known address; the unknown case gets a per-page ceiling sized for real traffic; the boot alarms name a missing `TRUST_PROXY`.
- code: the three order routes (the shape of `lp-view/route.ts:55-58`) and `boot-alarms.ts`.
- tests that must fail before and pass after: the file above; `src/lib/rate-limit.test.ts` and `the-token-comes-before-the-counter.test.ts` protect the rest.
- risk: a wider ceiling for the unknown case is weaker against a flood — the five-minute slot per phone and the honeypot stay.
- migration: no · money/stock/customer-data: no.

---

<a id="a-094"></a>
## A-094 — one hanging app endpoint holds the only worker loop: every other job waits behind «deliver-app-events»

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Order intake doors: WhatsApp, landing chats, Telegram, Zaki Pages, API v1 |
| Class | performance |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-40](../02-fix-plan.md#f-40) |
| Found as | `intake-12` |

**Where**

- `src/lib/jobs/tick.ts:89-116` — `for (const job of jobs) { … const wait = await deps.attempt(job); … }`, driven by `scripts/worker.ts:160-163`; 24 jobs in `src/lib/jobs/definitions/index.ts:68-103`; no time limit on a run (`scripts/worker.ts:62-66`, nothing in `runner.ts`)
- `src/lib/jobs/definitions/deliver-app-events.ts:17-26` — `const due = await dueDeliveries(50); for (const d of due) { if (await deliverOne(d.id)) ok++; }` («One at a time»)
- `src/lib/apps/events.ts:375-376` — each delivery waits up to `10_000` ms; `:263` `BACKOFF = [30, 120, 600, 3600, 21600]`; `:422-428` fifty due rows, oldest first; `tick.ts:72-76` the job is due again 60 s after it STARTED

**What happens**

when an installed app's server accepts the connection and does not answer, one run takes up to 50 × 10 s = 500 s and is due again at once. Each walk of the job list waits for it, so jobs meant for every one to five minutes (`sync-courier-status` 120 s, `release-stale-claims` 300 s, `convert-waiting-carts` 300 s, `deliver-conversions` 60 s, `watchdog` 300 s) run about once per eight minutes while it lasts; every delivery is attempted five times.

**What should happen**

the job's own header (`deliver-app-events.ts:7-10`): «a developer's outage costs them a delay and costs the seller nothing».

**Steps to reproduce**

1. An app installed with a webhook whose server hangs. 2. A normal day's events queue up. 3. `/admin/jobs`: «deliver-app-events» runs for minutes at a time; the others start late.

**Proof**

code-proof — the quoted lines. No test: no bound for a run is written anywhere, so a failing test would assert a number of mine.

**Who is hurt**

girls and supervisor (claims released late, courier statuses late) · owner (late conversions to the ad platform).

**Confidence** — high for the arithmetic; the trigger is specifically a server that hangs (a refused connection fails in milliseconds).

**Backlog** — none found (Q39 records the one worker process; RV2519 is about the reply body).

**Independent check of `intake-12`** — CONFIRMED

- Evidence re-read: 1. src/lib/jobs/tick.ts:89-116 is one serial walk — `const wait = await deps.attempt(job);` (113) — and due is counted from the last START (104-106; `lookAgainAt`, 72-76: «last start + interval»; src/lib/jobs/schedule.ts:86-88).
  2. scripts/worker.ts:160-163 `while (!stopping) { await tick(jobs, state, …); await new Promise((r) => setTimeout(r, 1000)); }`; `attempt` (62-66) awaits `runJob(job)` with no time limit, and src/lib/jobs/runner.ts sets none; 24 jobs in src/lib/jobs/definitions/index.ts:68-103.
  3. src/lib/jobs/definitions/deliver-app-events.ts:17-26 `const due = await dueDeliveries(50);` … `if (await deliverOne(d.id)) ok++;` («One at a time»); src/lib/apps/events.ts:375-376 abort after `10_000` ms, 263 `BACKOFF = [30, 120, 600, 3600, 21600]`, 422-428 fifty due rows, oldest first.
  4. No breaker: nothing disables an install or skips an address after failures (the only `appInstall.update` is the manual enable/disable, src/app/api/apps/installs/route.ts:67); docker-entrypoint.sh starts one worker per container.
  5. My test [`verify/verify4-pure.test.ts.md`](../proofs/verify/verify4-pure.test.ts.md) (the real `tick` and `isDue`, fake clock): a 50 × 10 s run starts the jobs after it 500 s late, the job is due again at once, and `deliver-conversions` runs twice in about 1001 s.
- Corrections: none; every cited line is exact. To add: 500 s needs fifty due rows to a server that accepts and never answers; each row costs at most 5 × 10 s in its whole life, so the stall is about rows × 50 s and ends by itself unless new events keep arriving; src/lib/jobs/definitions/deliver-conversions.ts has the same serial shape.
- Backlog: not found in BACKLOG_P2.md / docs (Q39, BACKLOG_P2.md:76, records the single worker process; RV2519 is about the reply body).
- On the severity: agree متوسط — a performance risk shown by code; it delays, loses nothing, and recovers.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-40](../02-fix-plan.md#f-40))

- rule: another party's slowness is paid only by its own deliveries.
- code: `deliver-app-events.ts` — a time budget per run (stop taking rows after ~20 s; the rest stay PENDING), and after N timeouts in a row for one `url` skip its remaining rows in that run. `deliverOne`, the envelope, the headers and the backoff do not change. `deliver-conversions.ts` has the same serial shape.
- tests that must fail before and pass after: a new job test — fifty due rows to a server that never answers; the run ends inside the budget and leaves the rest PENDING. `events.test.ts` and `events-sites.test.ts` protect the contract.
- risk: delivery order (not promised by `contracts/oms-app-events.v1/`).
- migration: no · money/stock/customer-data: no.

---

<a id="a-095"></a>
## A-095 — a collision on the order number is retried inside the transaction Postgres has already aborted — systems door, Telegram door, AI intake

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Order intake doors: WhatsApp, landing chats, Telegram, Zaki Pages, API v1 |
| Class | race |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-40](../02-fix-plan.md#f-40) |
| Found as | `intake-13` |

**Where**

- `src/lib/v1/order-intake.ts:501-564` — `db.$transaction(async (tx) => { for (let attempt = 0; attempt < 5; attempt++) { try { … orderRefFields(tx, …, attempt, now) … } catch (e) { if (code === 'P2002' && attempt < 4) continue; throw e; } } })`
- `src/lib/telegram/order-creation.ts:245-298` — the same loop inside `db.$transaction`; the failure becomes `CREATION_FAILED` (`:414`)
- `src/app/api/orders/ai-intake/route.ts:445-508` — the same
- the door that does it right: `src/lib/public-order.ts:674-697` — the loop is OUTSIDE, each attempt a new transaction («On Postgres a failed statement…»)

**What happens**

after the first P2002 every further statement in that transaction fails, so the second attempt throws another error and the order fails: a 500 to System 7 (the key is released, a retry works), a Telegram message under «للمراجعة», an error to the girl who pasted the order.

**What should happen**

the retry takes the next number in a fresh transaction, as the public door does.

**Steps to reproduce**

two orders of one company created in the same instant through two of these doors; the loser is not retried.

**Proof**

code-proof — the quoted lines beside `public-order.ts:674-697`.

**Who is hurt**

girls (a Telegram order to re-process by hand; a pasted order to paste again) · System 7 (a 500 on a busy minute).

**Confidence** — high (Postgres semantics; the public door's own comment).

**Backlog** — RV2320.

**Independent check of `intake-13`** — CONFIRMED

- Evidence re-read: 1. src/lib/v1/order-intake.ts:501-568 — `const order = await db.$transaction(async (tx) => { … for (let attempt = 0; attempt < 5; attempt++) { try { … orderRefFields(tx, companyId, prefix, attempt, now) …` and the decisive line 564: `if ((e as { code?: string })?.code === 'P2002' && attempt < 4) continue;`. The same loop inside `db.$transaction` at src/lib/telegram/order-creation.ts:245-300 (failure → `CREATION_FAILED`, 414) and src/app/api/orders/ai-intake/route.ts:445-508.
  2. src/lib/public-order.ts:671-697 keeps the loop outside and says why: «On Postgres a failed statement aborts the whole transaction, so a retry INSIDE it could not even run — every later statement answered «current transaction is aborted»». The generator says the same (src/lib/order-ref.ts:34-37).
  3. The collision is reachable: `nextOrderNumber` is `MAX(suffix) + 1 + attempt` with no lock (src/lib/order-ref.ts:50-58; no advisory lock or FOR UPDATE in these files) and the number is unique per company (prisma/schema.prisma:1328).
  4. Not run: it needs a real Postgres, which I may not touch. It rests on the code above and the repo's own two comments.
- Corrections: none that changes the finding; the ranges end two to four lines later than written (501-568, 245-300, 671-697). To add: the same in-transaction call is also at src/app/api/orders/route.ts:661, src/lib/winback-creator.ts:415, src/lib/order-migration.ts:329 and src/lib/replacement-order.ts:404, 548; and the race is between two creations with the same store prefix and year (the number's stem), through any door.
- Backlog: RV2320 (BACKLOG_P2.md:2061) — the same thing: «حلقات إعادة المحاولة عند `P2002` بـ6 أبواب إنشاء بتشتغل جوّا معاملة وحدة سبق وأبطلها Postgres — فإعادة المحاولة ما بتنتهي إلا بـ500»; held as a fixed blocker («إنشاء الطلب موانع ثابتة»: its own PR and the owner's yes), not intended. The block cites it correctly.
- On the severity: agree متوسط — a rare race, a visible failure, a second try works (the systems door releases its idempotency key, src/app/api/v1/orders/route.ts:60-123).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-40](../02-fix-plan.md#f-40))

as RV2320 records — move the loop outside the transaction at each door. Order creation (fixed blocker — its own PR and the owner's yes). migration: no · money/stock/customer-data: no.

---

<a id="a-096"></a>
## A-096 — a WhatsApp message delivered late moves the conversation's «last message» and the 24-hour window backwards

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Order intake doors: WhatsApp, landing chats, Telegram, Zaki Pages, API v1 |
| Class | logic |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-40](../02-fix-plan.md#f-40) |
| Found as | `intake-14` |

**Where**

- `src/lib/whatsapp/inbound.ts:108-110` `const ts = … new Date(Number(msg.timestamp) * 1000)` and `:180-191` `data: { lastMessageAt: ts, lastMessagePreview: previewOf(…), lastMessageType: type, lastInboundAt: ts, … }` — written without comparing with what is stored
- `src/lib/whatsapp/service-window.ts:10-16` — the window is `lastInboundAt` + 24 h; `src/lib/whatsapp/send.ts:87`, `:194` refuse a text outside it

**What happens**

Meta redelivers a message it could not deliver earlier (the webhook answered 500 or was down). If a newer message of the same customer is already stored, `lastInboundAt`, `lastMessageAt` and the preview go back to the older one: the conversation drops in the list, shows the old text, and the window closes early — «مرّ أكثر من 24 ساعة على آخر رسالة من الزبون…» while WhatsApp would still accept a text.

**What should happen**

both stamps only move forward; the preview follows the newest message.

**Steps to reproduce**

1. Customer writes at 09:00 while the webhook answers 500. 2. Writes again at 20:00 — stored. 3. Meta redelivers the 09:00 message at 21:00. 4. Next morning at 10:00 the agent is refused a text although the customer wrote fourteen hours ago.

**Proof**

code-proof — the quoted lines.

**Who is hurt**

girls (an early refusal, an old preview) · customer (answered later, by template).

**Confidence** — medium — certain in code; needs an out-of-order delivery.

**Backlog** — none found.

**Independent check of `intake-14`** — CONFIRMED

- Evidence re-read: 1. src/lib/whatsapp/inbound.ts:108-110 `const ts = … ? new Date(Number(msg.timestamp) * 1000) : new Date();` and 180-191 `data: { lastMessageAt: ts, lastMessagePreview: previewOf(type, text, parsed.meta), lastMessageType: type, lastInboundAt: ts, … }` — written with no comparison to what is stored. The only dedupe is by message id (112-118), which a message never stored passes.
  2. src/lib/whatsapp/service-window.ts:10-16: the window is `lastInboundAt` + 24 h; src/lib/whatsapp/send.ts:87, 194 refuse a text outside it. src/app/api/webhooks/whatsapp/route.ts:84-87 answers 500 on a processing failure: «Meta will retry on 500 anyway».
  3. My tests [`verify/verify4-inbound-order.test.ts.md`](../proofs/verify/verify4-inbound-order.test.ts.md) (real handler, fake db: the 20:00 message then the 09:00 one → both stamps = 09:00 and the old preview) and [`verify/verify4-pure.test.ts.md`](../proofs/verify/verify4-pure.test.ts.md) (`serviceWindow` closed at 10:00 next day from 09:00, open from 20:00).
- Corrections: none; lines exact. The trigger is outside the repository: Meta must hand over the older message after a newer one of the same customer was stored (a redelivery after a failure, or two webhook requests finishing in reverse order); how often it does I could not read. It heals with the customer's next message.
- Backlog: not found in BACKLOG_P2.md / docs.
- On the severity: agree منخفض.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-40](../02-fix-plan.md#f-40))

write `lastInboundAt` / `lastMessageAt` / the preview only when `ts` is newer than the stored value. Test: two inbound messages processed in reverse time order leave the newer stamps. migration: no · money/stock/customer-data: no.

