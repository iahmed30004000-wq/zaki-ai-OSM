# 06 — Open decisions

Plan version 2 · 2026-12-09 (adds §o–§r, facts 10–13 and the list of live screens, after the owner's orders of 16:01–16:04). Each item: the options, the recommendation, the reason, and what the plan does until the owner rules, so no build step is blocked.

## 1. The decisions the task left open

### (a) FIFO or weighted average cost
- **Option 1 — FIFO by batch (recommended).** Each batch keeps its own price; the oldest goes out first.
- **Option 2 — weighted average** per item and warehouse.
- **Why 1.** It is the owner's own description («1,200 بـ0.14 والمرة الجاية بـ0.12، كل دفعة بسعرها»), it is what the OMS already does at delivery, a sold or damaged unit can be traced to the purchase it came from, and a return goes back to its own batch at its own cost. An average would blend 0.14 and 0.12 and could not price «جزء من دفعة» or «مكوّن داخل دفعة».
- **If 2 is chosen.** Only `src/core/stock/fifo.ts` and the tests of S11 change; ship lots would carry the average of the day.
- **Seen today.** «مخزون التصنيع» in تيم ذكي values materials at the weighted average and shows «المتوسط المرجّح»; its production orders already take materials FIFO by lot. With option 1 the average stays on the item's card as a shown figure only.
- **Until ruled.** Built as FIFO.

### (b) A return goes back to متاح after a check, or at once
- **Option 1 — after the returns desk counts and inspects (recommended).** Sound units raise متاح; damaged or missing ones open an إتلاف.
- **Option 2 — at once**, when the courier says «مرتجع».
- **Why 1.** It is the live rule («ما بيرجع للمخزون غير لما أحط إنه استلم المرتجع وسليم», 21/10): a parcel in a van is not on the shelf, and the shop has already promised such units twice in the past.
- **Until ruled.** Setting `returns.restockMode = AFTER_CHECK`; the other value exists and is one switch.

### (c) The boundaries
- **Option 1 (recommended).** Countries, warehouses, wallets, items, batches and money in the ERP; stores, couriers, pixels, product listings and matching in the OMS.
- **Option 2.** Stores and couriers in the ERP as well.
- **Why 1.** A store is where orders, staff and the courier account live; moving it would pull the confirmation and shipping flows across the wire. Three precisions the plan adds: (1) stores, couriers and pixels are edited in an OMS general-admin area that needs no store context, never from inside a store or the entry screen; (2) a country is created in the ERP, and only its working hours, governorates and order prefix are edited in the OMS; (3) the product **listing** (name, price, offers, variant options) is the OMS's, the stock **identity** (item, batches, cost) is the ERP's, and one ERP item may be listed by several stores.
- **Until ruled.** Built as option 1.

### (d) The ERP as its own repo and app, or a module of the OMS
- **Option 1 — its own repo `zaki-erp`, its own database and deploy (recommended).**
- **Option 2 — a module inside the OMS.**
- **Why 1.** The OMS must confirm, ship and match with the ERP down. Finance needs a decimal-first schema and a ledger the OMS's 138 models were not built around. The two have different users, roles and release rhythm, and the OMS's guard tests are tuned to its own shape. Zaki Command already proves the pattern. The price is a protocol between the two (the counter, two outboxes, a nightly reconciliation), which the plan specifies.
- **If 2 is chosen.** Phase 1's link steps disappear, but every step of phases 4 and 5 becomes a risk to live order flows, and the «test copy first» rule is harder to keep.
- **Until ruled.** Built as option 1; S02 stops and asks if the empty repo does not exist.

## 2. Decisions from the addendum

### (e) Wallet per store — CLOSED by the owner, 9/12 15:27
The ERP is the master of every wallet; a wallet is created once and linked to a country and to one or several stores; the OMS shows each store its linked wallets and its own movements; every movement is tagged with store and country. Built in `02-architecture.md` §5.3 and steps S08, S17, S21.

### (f) When statement money enters the wallet
- **Option 1 (the supervisor's).** At approval, and approval is allowed only when matching is complete and the receipts cover the statement. Between the two: «مستحق على شركة الشحن».
- **Option 2 (today's code).** At approval, and approval needs a receipt, a matching run and a written reason for any gap; matching may close later.
- **Recommendation: option 1, with one precision.** «Complete» means every line has a verdict, and a disputed line may be parked as «قيد المراجعة» with a reason. Without that precision one disputed parcel holds the money of a whole statement, which is the problem the owner raised on 9/11 («طلبات بتاخد أسبوع تفسير») and solved with per-line settlement.
- **Until ruled.** S22 builds both gates behind `settlement.approvalNeeds`; the default stays today's. The ERP side is identical for both.

## 3. Rulings needed on conflicts the study found

Each has a default that the plan already uses.

| # | Question | Default in the plan | Why it needs the owner |
|---|---|---|---|
| g | The OMS «holds no costs», but the win-back rule «never sold under cost», 34 files and a published contract read a unit cost. May the OMS keep **one** figure per product, written only by the ERP and shown on no screen? | Yes (02 §5.7) | it is a small exception to «no costs in the OMS» |
| h | Test products: the bench was built as «أرقام لا تدخل أي حسبة». 9/12 says their ad costs are expenses. | Ad cost counts as an expense; test sales stay out of every total | it reverses part of an earlier ruling |
| i | When does a unit become «مشحون»? 29/11: when the waybill is printed. | The same moment | 9/12 says «shipping» without naming the moment |
| j | الربح الحقيقي: the owner's formula adds the change in stock. Capital also holds receivables. | Shown as three lines: ربح الكاش + فرق المخزون + فرق المستحقات, so the books close | a third term was added to his formula |
| k | Partners: today each store's net profit since its first statement is shared. In the ERP? | Shares apply to real profit since launch, for the whole company; each partner's balance in the OMS on launch day is carried as his opening line | money between partners |
| l | Does the business buy on credit from suppliers? | No: every cost line names the wallet it was paid from. If yes, supplier payables are added as one later step and shown as a deduction under capital | capital would be overstated otherwise |
| m | Ad accounts hold prepaid money. In capital? | Yes, as wallets of kind «حساب إعلاني», in their own row | his formula lists «wallets» only |
| n | Which country launches first, and is the base currency the dollar? | Base USD; order of launch chosen by the owner on the day S31 is green | scheduling |
| o | «مخزون التصنيع» already works in تيم ذكي: materials, units, suppliers, lots, recipes, production orders, counts. Does it **move** into the ERP, or stay there and be linked? | It moves: its code is ported, its data imported, and its screen in تيم ذكي becomes read-only with «انتقل لنظام الإدارة العامة» (01 §9, 02 §4.0). Staying would keep materials in one system and finished goods and money in another, and capital could not be exact | it retires a working screen of another system |
| p | Pixels are listed twice: in «مدير الطلبات» (عالمي / بلد / متجر) and in «مدير صفحات الهبوط» (with CAPI). One list? | Not touched by this plan; «الإدارة العامة» shows the first list as it is | outside stock and finance; his call whether it is a later task |
| q | The word for the document: «أمر تصنيع» (what تيم ذكي says today) or «أمر تجميع» (the 9/12 wording)? | «أمر تجميع»; the label is data and changes in one place | the team already reads the other word |
| r | The look: does the mockup «شكل شاشات الإدارة العامة» match what he wants? | Nothing is styled beyond the kit's defaults until he says yes (03, rule 18) | 9/12 16:02: he sees the look before anything is built |

## 4. Facts the supervisor is asked for (data, not decisions)

Needed before S31; none of them blocks S00–S30.

1. Which store each of the 11 wallets is tied to today, and which rows are the same real account.
2. The Jordan side: store names, the warehouse's name, and whether each Jordan store is already «موزّع على مخازن».
3. Company names of the couriers, and which stores hold an account with each.
4. Each pixel's scope (عالمي / بلد / متجر), in both systems.
5. For each product: made in-house, fully made by a factory, or bought ready — and for the in-house ones, the materials of one piece.
6. Ad accounts: the list, and which wallet tops up each.
7. Whether «سحب الإنفاق» from Meta is running today or spend is typed by hand.
8. The number of partners (no names, no shares needed in any document).
9. The names to use: `zaki-erp`, `erp.zakiai.io`, `erp-test.zakiai.io`, `test.zakiai.io`.
10. Is «مخزون التصنيع» in تيم ذكي in real use: how many materials, lots, recipes and orders does it hold, and in which space?
11. Are «طلب مصروف» and «تحويل بين الصناديق» switched on in تيم ذكي, and what are the boxes called?
12. How a merge reaches the live site today: the supervisor names `MKory18/zaki-ai-OSM-1` as the mirror Coolify deploys, while the OMS `AGENTS.md` says CI builds the image from the working repo and that mirror deploys nothing.
13. Repositories, if any, for studio.zakiai.io, trend.zakiai.io and clipper.zakiai.io, and what n8n runs today.

## 5. Live screens asked for (one list)

The live sites need a sign-in the session never types, so nothing below was opened. A screenshot and the page text of each is enough. They confirm data and the look; the plan does not wait for them.

| System | Screens |
|---|---|
| «مدير الطلبات» crm.zakiai.io | «المحافظ» of each store · «أرصدة المخزون» with the warehouse filter, for one Syria store and one Jordan store · «التصنيع» · «صافي الربح» · «شركات الشحن» · «بكسل الإعلانات» · «صفحات الهبوط» (the wheel, as the owner sees it) · «رموز الأنظمة» |
| «تيم ذكي» workspace.zakiai.io | «مخزون التصنيع»: المواد، one material's page, الوصفات، أوامر التصنيع، التقارير · «الطلبات» with one «طلب مصروف» · «الأتمتة» (the tokens and the two door switches) |
| «مدير المهمات» mediabuyer.zakiai.io | «الأرقام» for one product (cost, «تكفي كم يوم», profit) · «الربط» |
| «مركز القيادة» command.zakiai.io | «رأس المال» · «الأنظمة» |
| «مدير الردود» | the bot's settings page (the order-system link and the product list as the bot reads it) · the replies dashboard's «المنتجات» |
| «مدير صفحات الهبوط» pages.zakiai.io | «الصفحات» in the wheel view · «البكسلات» |

## 6. Assumptions written into the plan

- Sellable goods are whole pieces; only materials use مل, غرام and the like.
- One company. `companyId` is kept on OMS-facing rows for alignment, not for multi-tenancy.
- A cost that belongs to a batch is a cost line of that batch; overheads are expenses and never enter a unit cost.
- The courier's delivery fee is inside the statement's net and is shown as a figure, not booked as a second expense.
- A country switches as a whole; two stores sharing a warehouse cannot be in different modes.
- The OMS keeps pulling ad spend from Meta; the ERP reads the OMS's published door. Ad tokens never leave the OMS.
- The stock core of the ERP is Workspace's «مخزون التصنيع» moved and extended (§o); if the owner rules that it stays in تيم ذكي, S07, S11, S12 and S15 keep their design and S31's «مواد تيم ذكي» step becomes a standing link instead of a one-time move.
- The bot `zaki-chatbot` is the replies system that answers customers today; system 7 (`AIresponse`) reads the same OMS door. Both are served by one optional field on that door.
- «تسجيل دخول» to an AI provider is offered only where that provider gives an official sign-in for API use; otherwise the choices are an API key, an OpenAI-compatible address, the owner's own server, or the ERP's connector endpoint.
- Themes are original palettes and type; no third-party character or brand artwork is used in any of them.
- The plan's Markdown files are in English for the build session, with every UI string in Arabic; the owner's summary is Arabic HTML. Say the word and the Markdown files are delivered in Arabic as well.
