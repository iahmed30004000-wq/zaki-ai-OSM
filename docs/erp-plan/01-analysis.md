# 01 — Analysis: what exists, what is strong, what is doubled

Plan version 2 · 2026-12-09 · planning only. Version 2 adds the second pass over every system (the owner's order of 16:04): §1, §2, §8 and §9.

## 1. What was read, and how far to trust it

Read twice. The first pass (before the plan) followed the stock and money paths. The second pass is the owner's order of 9/12 16:04 («study every system properly»): for every repository its rule file, its whole data model, its contracts, its `/api/v1` doors and its main screens were listed and then searched **by meaning** (stock, batch, lot, material, supplier, recipe, wallet, box, expense, cost, capital, an approval that carries an amount). No repository had moved between the two passes. What the second pass changed in the plan is in §9.

| System (the owner's name) | Live | Repo and commit | What was read |
|---|---|---|---|
| Zaki OMS «مدير الطلبات» | crm.zakiai.io | `iahmed30004000-wq/zaki-ai-OSM` `5f121d4` (main with PR #684) | schema (5,640 lines, 138 models), route registry, the finance / inventory / settlement / reservation libraries, the three contract folders, the 29 `/api/v1` doors, `AGENTS.md`, the architecture guard (`.claude/skills/crm-oms-guard`), `docs/ARCHITECTURE.md`, the onboarding guide, the backlog's warehouse rows |
| OMS, older copies | — | `MKory18/Zaki-ai-CRM` `67c0890` (the origin; PR #164, 4/11) · `MKory18/zaki-ai-OSM-1` (the mirror) | the first only to confirm it is stale (no warehouses, 125 migrations against 199); the mirror is a fast-forward copy and was not read |
| Zaki Pages «مدير صفحات الهبوط» | pages.zakiai.io | `MKory18/zaki-pages` `48d89a3` | README, the five contract files, every door (`/api/v1/{analytics/daily,command/snapshot,leads/count}`, `/lp-api/*`, `/webhooks/oms*`, the admin API), the database tables, the admin screens, the wheel |
| Zaki Response «مدير الردود»: the bot that answers customers today | chat.zakiai.io (Chatwoot) and the bot's own dashboard | `MKory18/zaki-chatbot` `c1178ad` | README, the settings in `bot.py`, `oms.py` (the OMS doors it calls), `command.py`, its contract |
| Replies, system 7 | its dashboard | `MKory18/AIresponse` `4c40258` | `AGENTS.md`, 69 models, `contracts/` (the origin of `oms-app-events.v1`), its six `/api/v1` doors, the OMS client and sync, the nav model |
| Zaki Team «تيم ذكي» (Workspace) | workspace.zakiai.io | `iahmed30004000-wq/zaki-workspace` `b2b4854` | `AGENTS.md`, 138 models, the door contracts (v1, v2, MCP, Command), the `/api/v1` and `/api/v2` doors, **the manufacturing ledger «مخزون التصنيع»** (15 models, 8 services, 28 routes, 5 screens, 4 migrations), the money forms, task rewards, the wheel math |
| Zaki Task «مدير المهمات» (the media buyer) | mediabuyer.zakiai.io | `iahmed30004000-wq/zaki-mediabuyer` `bd5be03` | `CLAUDE.md`, 80 models, the five contracts, the `/api/v1` doors |
| Zaki Command «مركز القيادة» | command.zakiai.io | `iahmed30004000-wq/zaki-command` `5fba0c1` | `AGENTS.md`, 40 models, the contract schemas, the 16 engines, the screens |
| Zaki Link | link.zakiai.io | `iahmed30004000-wq/zaki-link` `ef28c91` | README and server: a remote-desktop app (Windows host, phone viewer, relay). No business data, no door: nothing to reuse and nothing to link |
| Old finance attempt | — | `iahmed30004000-wq/wudooh-finance` `ff251b0` | README, engine functions; ideas only |
| To be linked later | studio.zakiai.io · trend.zakiai.io · clipper.zakiai.io · n8n | no repository given | not read; each gets an empty card on the ERP's «الربط» screen (02 §10.7) |

Live: before the instruction to work from code, two screens of `crm.zakiai.io` were opened read-only (the dashboard and «أرصدة المخزون» of «متجر صحة بلس · سوريا · USD»). They matched the code: the ten menu lines, the seven tabs of «المخزون والمنتجات», the three figures «على الرف / محجوز / متاح», a warehouse filter. Nothing was clicked that writes.

Not verified, because it is data and not code — the supervisor is asked for these in `06-open-decisions.md` §4: which store each of the 11 wallets is tied to today; whether the Jordan store is already placed in warehouses and the Jordan warehouse's name; the couriers and accounts of each store; the scope of each pixel; whether «مخزون التصنيع» in تيم ذكي holds real materials, lots and orders today. The live sites need a sign-in the session never types; the screens it asks to see are listed once in `06-open-decisions.md` §5.

## 2. Checked before calling anything missing

| Claim | Evidence |
|---|---|
| Warehouses, transfers with landed costs, exits with seven reasons, blind counts, keeper statements and variants per warehouse **exist** in the OMS | migrations `20261119100000_warehouses` … `20261128090000_old_stock_has_a_warehouse`; `src/lib/{warehouses,stock-transfers,stock-exits,stock-counts,variant-stock}.ts` |
| FIFO **exists**: goods are drawn oldest batch first at delivery | `stock-consumption.ts`, `receiving.drawDownStock`, `product-cost.ts` |
| A fixed cost per product **exists** (owner, 1/11) and wins over the batches | `product-fixed-cost.ts`, table `product_fixed_costs` |
| Partners, shares, draws and «مكسور عليه» **exist** | `partners`, `partner-statement*.ts` |
| A test bench **exists** as a store flag, outside every figure | `Store.isTest`, `test-store.ts` |
| The password eye **exists** in the OMS UI kit | `src/components/ui/Input.tsx` |
| Themes **exist**: 14 original ones, a default per role | `src/lib/system-themes.ts` |
| Per-role menu arrangement **exists** | `nav_arrangements`, `nav-arrangement.ts` |
| Pixels already link as عالمي / بلد / متجر | `TrackingPixel.storeId`, `countryId` |
| The 3D wheel **exists**, in Zaki Pages, not in the OMS repo | `zaki-pages/admin/src/PagesView.tsx` (`flow · grid · list`); tested math in `zaki-workspace/src/lib/knowledge/cover-flow-math.ts` |
| «إضافة بلد» is on the entry picker and again on the geo screen | `src/components/shell/EntryPicker.tsx:272`, `GeoSettingsScreen.tsx:247` |
| Money moves at approval, not at the receipt | `src/app/api/finance/statements/[id]/route.ts:466`, `settlement-gates.ts` |
| Materials with exact unit conversions, suppliers, lots with a proof photo, «استلام بدون سعر» with one later price and numbered corrections, versioned recipes, production orders (materials issued FIFO by lot, returned, real output, waste, cost frozen at completion), two-hand counts and four reports **exist — in Zaki Workspace, not in the OMS** | `zaki-workspace › prisma/schema.prisma` (`Material`, `MaterialUnit`, `Supplier`, `MaterialLot`, `MaterialMovement`, `MaterialCount`, `MaterialCosting`, `MaterialPriceCorrection`, `Recipe`, `RecipeVersion`, `RecipeLine`, `ProductionOrder`, `ProductionOrderLine`, `ProductionOrderMovement`, `ProductionOrderCostLine`) · `src/server/services/manufacturing*.ts` · `src/lib/manufacturing/costing.ts` · `src/app/(app)/manufacturing/**` · migrations `20261104131500_mfg_ledger` … `20261108100000_mfg_correct_priced_lot`. Its own screen says «بيحفظ المخزون والكلفة بس. مش محاسبة»: no wallet, no warehouse, no variant, nothing linked to the OMS; stock value by weighted average |
| In the OMS itself, materials, recipes and an assembly that consumes parts **do not exist** | no such model among the OMS's 138; `/api/production` takes four typed cost buckets and free lines and consumes nothing |
| Requests for office money **exist** in Workspace as approval forms: «طلب مصروف» and «تحويل بين الصناديق», up to three approvers, an amount and a box | `zaki-workspace › src/lib/approvals/forms.ts` (`FORM_PURPOSES = expense, transfer`), `ApprovalRequest.amountMinor`, switch `expenseForms`; they move no wallet |
| Opening counts **exist** in the OMS for stock and for wallets | `src/lib/stock-opening-count.ts`, `src/lib/wallet-opening-count.ts` |
| A daily ad-spend table and its read door **exist** in the OMS | `GET /api/v1/ad-spend`, `src/lib/v1/ad-spend.ts` |
| «تكفي كم يوم» for a product **exists** as a door field | `GET /api/v1/products?fields=stock_days`, `src/lib/stock-ledger.ts` |
| The live replies bot and system 7 read stock from the same OMS door | `zaki-chatbot/oms.py` (`stock_status`), `AIresponse/src/modules/oms/client.ts` (`/api/v1/products?for=replies&fields=aliases`) |
| Pages and the replies bot keep their OMS link **in their own settings**, sealed | `zaki-pages/src/server/oms-token.ts` (one token per store, «الربط بنظام الطلبات»; the environment key is the legacy fallback) · `zaki-chatbot/bot.py` (`oms_url`, `oms_token` per page on `/admin`) |
| Pixels exist twice: in the OMS and in Pages | OMS `TrackingPixel` (عالمي / بلد / متجر) · Pages table `pixels` (scope `ALL · LANDING · PAGES · COUNTRY`, CAPI, health) |
| No stock door names a wallet | `walletId` appears zero times in `api/inventory/route.ts`, `api/production/route.ts`, `receiving.ts`; the schema says of transfers and exits «no money: no wallet, no expense, no profit» |

## 3. Strengths to keep and carry into the ERP

**OMS**
- One rule, one file, one guard test. `every-route-asks-who`, `every-money-writer-is-known`, `the-inventory-invariants`, `money-written-once`, golden files per door. The ERP copies the habit.
- Nothing is deleted: wallet movements, expenses, draws and batches are reversed or stopped, with a reason.
- Two hands on anything that can hide a loss: daily closing, exits, counts, transfer shortfalls.
- Blind counting, and a keeper statement.
- Reservation per line, inside the confirming transaction; holds that outlast «مرتجع» until the returns desk has counted.
- Batches as the home of cost, with families so a run split across places is costed once.
- Settlement in two stamps (money, then matching) with gates that a screen and the server read alike.
- Published contracts with golden answers, scoped system tokens, a delivery log with retries, idempotency records.
- Secrets typed in the site and sealed; a local-only guard for any text that carries a customer.
- A test kit on a real PostgreSQL (`scripts/verify-on-postgres`).

**Command**: aggregates only; every figure with formula, source, time and tag; settings over code; provider chain with budgets; decision queue with a kill switch. **Media buyer**: code computes every number, every change is a ChangeSet with approval. **Replies**: signed outbox with a duplicate-proof key, a PII guard. **Workspace**: a task door with `Idempotency-Key`, a card door (`POST /api/v2/messages`), approval chains; and in «مخزون التصنيع» an append-only ledger guarded by database triggers, exact quantities and unit conversions, a proof photo or a written reason on every receipt, late pricing and numbered corrections that never re-price the past, recipes written once per version, an order's cost frozen at completion with a largest-remainder split, and cost fields cut on the server for anyone without the cost key. **Pages**: the OMS stays the only source of product, price and stock; the wheel view.

## 4. Weaknesses to fix

| # | Weakness | Where | Fix |
|---|---|---|---|
| W1 | Every screen lives behind a chosen country and store; general admin is reached from inside a store | `geo-context.requireContext`, `/entry` | general admin outside the store, in both systems (S04, S30) |
| W2 | Stock is the store's; a warehouse is only «where» | `ProductionBatch.storeId`, `reservation.ts` header | stock belongs to the warehouse; stores are linked with a priority (S07, S16–S19) |
| W3 | One quantity kept in four shapes: batch remainders, `ProductVariant.onHand`, `ProductVariantStock` per warehouse, and what open orders hold; plus «بلا مكان» rows and an old-stock home | schema, `old-stock-home.ts`, backlog RV2617–RV2674 | one counter row per warehouse × item × variant, written by one function (S16) |
| W4 | Three answers to «what does a unit cost»: the fixed figure, the weighted average, the FIFO cost at delivery | `product-fixed-cost.ts`, `product-cost.ts`, `stock-consumption.ts` | FIFO batch cost in the ERP; the OMS keeps one ERP-fed reference (02 §5.7) |
| W5 | Stock costs never leave a wallet: a run's cost, a receipt's cost and a transfer's landed cost are typed numbers | §2 last row | every cost line is paid from a wallet in the same entry (S11–S13); capital can finally be trusted |
| W6 | Goods that leave without a sale move no money and no profit («report only») | `stock-exits.ts` | إتلاف posts a loss or a receivable (S14) |
| W7 | Money on orders, expenses and batches is `Float` (`Order.totalAmount`, `Expense.amount`, batch costs) beside `Decimal` wallets | schema | the ERP is decimal end to end; OMS events carry money as strings rounded once by `money.roundMinor` |
| W8 | Eight expense categories fixed in code; an expense knows a store or nothing | `expense-grade.ts`, `Expense.storeId` | types added inline; four levels with a split per item (S09) |
| W9 | A wallet belongs to one store; the same real account must be made once per store | `Wallet.storeId`, `@@unique([companyId, storeId, name])` | one wallet in the ERP, linked to stores (S08, S21) |
| W10 | Profit is per store, on an accrual-like basis, with no capital figure and no stock change | `profit-to-date.ts` | cash profit, real profit and capital in the ERP (S25) |
| W11 | Ad spend sits in three places and is booked in none; a typed «تسويق وإعلانات» expense can double it | `Campaign.spend`, `ad_spend_days`, `Company.settings.benchSpend`, category MARKETING | one approval queue, one booking (S24) |
| W12 | No materials, units, suppliers or recipes; a «تشغيلة إنتاج» consumes nothing | `/api/production` | items, recipes and assembly (S07, S12) |
| W13 | A courier company and its governorate prices are repeated per store | `DeliveryProvider.storeId`, `DeliveryFee` | company under the country, accounts per store (S30) |
| W14 | App events give up after five attempts | `events.ts` `BACKOFF` | the ERP link reads a log by sequence and is poked; nothing is lost (S05) |
| W15 | The replies bot keeps its Chatwoot and model keys in the environment (its OMS link is already in its own settings, like Pages') | `zaki-chatbot/README.md` | follow-up outside this plan, one PR, to honour «المفاتيح من إعدادات الموقع» |

## 5. Duplications and conflicts, each with the one place that keeps the job

| # | Doubled today | Kept by |
|---|---|---|
| D1 | A country is added on the entry picker and on the geo screen | ERP «البلدان»; both OMS forms go (S30) |
| D2 | The same article in two stores is two products, a «twin» pair and a transfer between stores | one ERP item; `ProductPair` and BETWEEN_STORES transfers are no longer needed (S07, S20) |
| D3 | Stock quantity in four shapes (W3) | the OMS counter for quantity, ERP batches for cost |
| D4 | Three unit costs (W4) and `Order.estimatedCostOfGoods` as a fourth, frozen copy | ERP ship lots; the OMS field becomes the reference figure only |
| D5 | «A partner took something»: a draw (money), a withdrawal record (no money), an exit with reason «سحب شريك» (goods) | ERP partner statement: draws in money and in kind (S10, S14) |
| D6 | One real wallet as several store wallets (W9) | ERP wallet with store links |
| D7 | An expense is a row in `expenses`, a row in `wallet_movements`, and a legacy `financial_transactions` type | ERP ledger; the OMS keeps only the entry it typed (S21) |
| D8 | Ad spend in three places (W11) | ERP `AdSpendDay` |
| D9 | Courier definition and prices per store (W13) | OMS `CourierCompany` under the country |
| D10 | Goods lost in five places, each priced its own way: exits, transfer shortfalls, count differences, damaged returns, the tracking write-off | ERP إتلاف, one document (S14) |
| D11 | Capital and receivables are derived in Command from OMS facts and would be computed again in the ERP | ERP computes; Command reads `erp-command.v1` (S27) |
| D12 | Profit per product in the OMS (`/api/finance/profitability`, product grades, the intelligence centre), in Command (`engines/profit.ts`) and in the media buyer | ERP `profit/by-node`; the others read it |
| D13 | Exchange rates kept by the OMS, by Command and by the old finance attempt | ERP `ExchangeRate` |
| D14 | Stock availability copied into the replies catalogue (`stockQty`) | acceptable mirror of the OMS counter; the source stays one |
| D15 | Two finance attempts: the OMS finance screens and `wudooh-finance` | ERP; `wudooh-finance` is archived, its ideas reused (balanced entries with reversal, receivable ageing, cash forecast) |
| D16 | Materials, lots, recipes and production orders live in Workspace («مخزون التصنيع»); finished goods and their batches live in the OMS; a newly written ERP would be a third home | the ERP, by **moving** the Workspace ledger (its code ported with its tests, its data imported) instead of writing a new one: S07, S11, S12, S15, S26, S31. The Workspace screens are marked «انتقل» and go last (S35). Needs the owner's word: 06 §o |
| D17 | Staff ask for office money in Workspace («طلب مصروف») and the same expense is typed again where the wallet is | Workspace keeps the request and its approvers; the ERP receives the approved request as a draft expense and is the only place money moves (S28) |
| D18 | Daily ad spend is kept by the OMS (`/api/v1/ad-spend`) and by the media buyer (`InsightDaily`) | the ERP reads one door, the OMS's (S24); the media buyer keeps its rows for its own decisions |
| D19 | Two pixel lists: OMS `TrackingPixel` and Pages `pixels` | outside stock and finance, not merged by this plan; flagged for the owner (06 §p) |

| # | Conflict between rules | Resolution in this plan |
|---|---|---|
| C1 | «The OMS holds no costs» against the confirmation centre's win-back rule «never sold under the cost of its pieces», 34 files reading the order's cost, and `oms-command.v1` requiring `cogs` | one reference figure per product, written only by the ERP into the table that already feeds all of them; no cost or profit screen in the OMS (02 §5.7). Needs the owner's nod: 06 §g |
| C2 | 1/11 «سعر تكلفة المنتج ثابت ولا يتغير أبداً» against 9/12 «each batch keeps its own price, FIFO» | the newer wins; the fixed-cost table becomes the ERP-fed reference |
| C3 | The bench: «أرقام لا تدخل أي حسبة» against 9/12 «test products' ad costs count as expenses» | the newer wins for ad cost only; test sales stay out of every total (S24) |
| C4 | 9/11 «money never waits on a disputed line» (per-line settlement) against the recommendation «approval only after matching is complete and receipts cover» | both gates are built behind one setting; the owner chooses (06 §f) |
| C5 | 29/11 «the order leaves the shelf when the waybill is printed» against 9/12 «shipping moves محجوز to مشحون» | the same moment: مشحون starts at the waybill (06 §i) |
| C6 | Warehouse plan decision 3 «whoever creates the shipment picks the warehouse» against 9/12 «priority links» | priority at confirmation; the shipper may still change it (02 §3.4) |
| C7 | 9/12 «a wallet can be shared by several countries» against 9/12 15:27 «linked to a country and to stores» | home country plus store links; each movement carries its own country |
| C8 | Split methods: two in one text, four in another | all four |
| C9 | «Stores are never added from inside a store» against «stores live in the OMS» | an OMS general-admin area that needs no store context (S30) |
| C10 | Partners' shares are cut today from each store's net profit since its first statement; the ERP has real profit since launch | 06 §k, with a default |
| C11 | Replies and Workspace `AGENTS.md` ask for .docx + PDF for the owner; 9/12 says PDF or HTML, never .docx | the newer wins; a one-line edit in those two files, outside this plan |
| C12 | Command «never moves money» and owns a decision queue; the ERP's AI must act with approval | the ERP executes only its own documents; cross-system decisions stay in Command (02 §10.6) |
| C13 | Workspace values material stock at the weighted average («المتوسط المرجّح», built 4/11); 9/12 says each batch keeps its own price | open decision (a). With FIFO the ported ledger prices a movement at its lot's price and shows the average only as a figure; with the average it is kept as built |
| C14 | The supervisor (9/12 16:04) names `MKory18/zaki-ai-OSM-1` as the mirror Coolify deploys; the OMS `AGENTS.md` says that mirror deploys nothing and CI builds the image from the working repo | a fact to confirm (06 §4). The plan relies only on what both agree on: a merge is not a deploy, and the owner presses «Redeploy» |

### 5.1 Where the plan changes the OMS's own architecture guard

The OMS repo carries a contract, `.claude/skills/crm-oms-guard/` («report conflicts, do not resolve them»). The owner's decisions of 8–9/12 change that contract in the places below. They are reported here, not silently overridden: approving this plan is the owner's approval of these changes, and each is written into the guard's reference files by the step named.

| Guard clause today | What the plan does | Amended in |
|---|---|---|
| `architecture.md` «Hierarchy and entry»: «Add country» on the country picker; country and store injected into **every** API request; creating a country provisions its default wallet | countries come from the ERP; a general-admin area needs no store; no wallet is provisioned by the OMS | S30 |
| `architecture.md` «Navigation — nine groups, ten lines» and the access table | a tenth group «الإدارة العامة»; later the inventory-in/out and money screens leave the map | S30, S35 |
| `invariants.md` Inventory: «stock enters only through a supplier batch or an explicit adjustment» | in the OMS, stock changes only through the ERP door or an order's own events; the batch rule lives on in the ERP | S20 |
| `invariants.md` transfers: twins, «no exchange rate», «a shortfall is a report only — no wallet, expense or profit is ever written by a transfer» | the OMS has no transfer door; in the ERP every cost leaves a wallet and a shortfall is priced (owner, 9/12: capital must be exact) | S20 |
| `invariants.md` Settlement: a receipt names a wallet; hard stop «no fund movement before settlement approval» | **kept**; the wallet is an ERP wallet linked to the store and the ERP posts the movement on the approval event | S22 |
| Hard stop «a second reservation table» | none is built: a line's hold stays `OrderItem.reservedQty`; `stock_counters` replaces batch remainders as the shelf figure and is declared GENUINELY NEW in S16's anti-duplication table | S16 |
| Hard stop «available stock, profit … never computed in frontend code» | **kept** in both systems | — |
| `stages.md` ends at Stage 12 | the counter swap and the money swap are added as stages | S16, S21 |

## 6. The OMS, part by part

Labels: **يضل** stays as it is · **يتبدّل** the old part comes out and a new one goes into the same place · **ينشال** a duplicate; the named part keeps its job.

| Screen (path) | Label | What happens | Why |
|---|---|---|---|
| لوحة التحكم `/dashboard` | يتبدّل | the profit tile is fed by the ERP (S35); the rest stays | the OMS no longer computes profit |
| الطلبات `/orders`, نافذة الطلب | يضل | «تكاليفنا على هذا الطلب» leaves in S35 | orders are the OMS |
| زبائن ما كمّلوا · العملاء · طلبات تلجرام · صندوق الواتساب · رسائل اللاندينج | يضل | — | stores' work |
| شغلي · الطلبات الجديدة · التوزيع · المتابعة · قايمة الاسترجاع · محرر القواعد | يضل | untouched | agreed and finished (owner, section C) |
| الإشكالات `/confirmation/issues` | — | another session is removing it | not this plan's |
| التجهيز · دفعات الشحن · متابعة الشحن | يضل | read the counter instead of batches (S19) | same screens, new source |
| إنشاء شحنة `/ops/shipments/new` | يتبدّل | the warehouse picker defaults to the reserved warehouse | priority links |
| المرتجعات `/ops/returns` | يتبدّل | a sound return raises متاح on the counter; a damaged one opens an إتلاف in the ERP | return after a check, one loss document |
| المنتجات `/products` | يتبدّل | listing stays; «التكلفة الثابتة» leaves; the product shows its ERP item | cost is the ERP's |
| أرصدة المخزون `/inventory/balances` | يتبدّل | becomes the counter view: الكل · متاح · محجوز · مشحون per warehouse; receive, recount, placement leave | the OMS keeps a counter only |
| تشغيلات الإنتاج `/manufacturing` | ينشال | ERP «أوامر التجميع» and «استلام دفعة» | D3, W12 |
| حركات المخزون `/inventory/movements` | ينشال | ERP «حركات المخزون»; the OMS keeps the counter's own event list on the balances screen | D3 |
| نقل البضاعة `/inventory/transfers` | ينشال | ERP «النقل بين المخازن» | costs must come from a wallet (W5) |
| إخراج بضاعة `/inventory/exits` | ينشال | ERP «الإتلاف والإخراج» | W6, D10 |
| الجرد `/inventory/counts` | ينشال | ERP «الجرد» | one stock book |
| عهدة المندوبين `/finance/agents` | يضل | — | follows the courier |
| التحصيل والكشوف `/finance/collection` | يتبدّل | the receipt's wallet is an ERP wallet linked to the store; approval emits an event instead of writing a movement | wallets are the ERP's |
| المطابقة `/finance/matching` | يضل | emits «matched» and «corrected» | matching is separate from profit |
| الإغلاق اليومي `/finance/closing` | ينشال | ERP, once per real wallet | D6 |
| المحافظ والحركات `/finance/wallets` | ينشال | ERP «المحافظ»; the store keeps «حركات المتجر» and the expense form | owner decision 9/12 15:27 |
| التحويلات `/finance/transfers` | ينشال | ERP «التحويلات» | D6 |
| الأرباح `/finance/profit` | ينشال | ERP «الأرباح» and «الشركاء» | W10, D12 |
| العمولات `/settings/commission` | يتبدّل | rules and accrual stay; the payout is paid from an ERP wallet | money leaves from one place |
| قواعد المال `/finance/rules` | يتبدّل | the per-line settlement card stays; the partners card goes to the ERP | D5 |
| لوحة الأداء · الحملات | يضل | — | growth is the stores' |
| مركز الذكاء `/growth/intelligence` | يتبدّل | keeps demand-side intelligence; cost-based grades become an ERP view | D12 |
| منصّة التجريب `/growth/bench` | يتبدّل | hand-written spend also goes to the ERP for approval | C3 |
| المتجر · صفحات الهبوط | يضل | another agent's paths | — |
| البلدان والمتاجر `/settings/geo` | يتبدّل | stores move to OMS «الإدارة العامة»; countries and warehouses become mirrors | W1, D1 |
| إضافة بلد on `/entry` | ينشال | ERP «البلدان» | D1 |
| شركات الشحن وأجورها `/settings/couriers` | يتبدّل | company under the country, accounts per store, in OMS «الإدارة العامة» | W13 |
| بكسل الإعلانات `/settings/tracking` | يتبدّل | same data, shown in «الإدارة العامة» as stand-alone elements linked to stores | isolated elements |
| قنوات الطلبات · الربط · الذكاء والنصوص · التطبيقات · النظام · رموز الأصالة · باركود المنتجات · المهام المجدولة · قواعد الموظفين · الموظفين · الصلاحيات | يضل | «الربط» gains the ERP card | how the OMS runs |
| طلبات التعديل · تنبيهات الخصم · خصومات الموظفين · سجل التدقيق · أعطال التطبيق · القائمة السوداء | يضل | — | control of the stores |

Concepts under the screens:

| Concept | Label | Note |
|---|---|---|
| Reservation at confirmation, per line, in one transaction | يتبدّل | same function, reads and writes the counter |
| Batches, draw-down, batch families, placement, old-stock home | ينشال | ERP batches; the OMS tables freeze as history |
| `ProductPair` twins and transfers between stores | ينشال | one ERP item |
| Variant stock per warehouse | يتبدّل | counter rows by variant |
| Wallet, movement, transfer, closing, opening count | ينشال | ERP |
| Expense | يتبدّل | typed in the store, booked in the ERP |
| Statement, receipt, matching, per-line settlement | يضل | plus events |
| Commission ledger, penalties, payslips | يضل | payout paid by the ERP |
| Partners and draws | ينشال | ERP |
| Campaigns, ad accounts, daily spend pull, attribution | يضل | the ERP reads `/api/v1/ad-spend` |
| App events, system tokens, idempotency, audit | يضل | reused by the ERP link |

## 7. Every expense item found (the seed list of S04)

Found by reading the OMS's categories (`MANUFACTURING PACKAGING SHIPPING MARKETING COMMISSION SALARIES OFFICE OTHER`), batch cost buckets and free lines («قالب», «أجرة عامل», «شحن المواد»), landed-cost kinds (`TRANSPORT CUSTOMS OTHER`), exit reasons, courier fee and return fee, commission and payslip ledgers, penalties, settlement differences, the tracking write-off, wallet transfers, the bench's spend, and the owner's own list (8/12, 9/12). All are editable seeds; each has a default level and split the owner can change.

| Group | Types |
|---|---|
| الناس | رواتب (تأكيد، متابعة، تجهيز، شحن، محاسبة، إشراف) · عمولات موظفين · حوافز · أمين مستودع · مندوبين · مشرف بلد · موظف لكل البلدان |
| الإعلانات | صرف إعلانات (لكل منتج) · عمولة شحن الحسابات الإعلانية · إعلانات منتجات تجريبية · تصوير ومحتوى · مؤثرين |
| الاشتراكات والأنظمة | ذكاء اصطناعي · سيرفرات واستضافة · دومينات · واتساب API · برامج وأدوات · رسائل نصية |
| المكان | إيجار مكتب · إيجار مخزن · كهربا ومي وإنترنت · صيانة · مستلزمات مكتب |
| البنوك والتحويل | رسوم بنوك · عمولات تحويل · صرافة · عمولات محافظ إلكترونية |
| الشحن | أجور مرتجع · نقل داخلي عام · تغليف عام (مش على دفعة) |
| البضاعة | عيّنات وهدايا · هدر وتالف (من الإتلاف) · فرق جرد · فرق تحصيل من شركة الشحن |
| رسمي وإداري | تراخيص · استشارات |
| أخرى | سفر وتنقلات · ضيافة · أخرى (بجملة) |

Not expense types, on purpose: a cost that belongs to a batch (materials, manufacturing, packaging, bottles, stickers, cartons, shipping of that batch, customs, transfer costs) is a batch cost line and lives in the unit cost; the courier's delivery fee is inside the statement's net and is shown as a figure, not booked a second time; a partner's draw is not an expense. No tax, VAT, government-fee or zakat type exists or may be added (a guard test refuses those words in the seed).

## 8. Per system: what it already has, and what changes

«Reuse» is what the ERP or the plan takes as it is instead of building again. Nothing is removed without being marked first.

| System | Already has — reuse, do not rebuild | Change | Remove (last, marked) | Pause |
|---|---|---|---|---|
| OMS «مدير الطلبات» | reservation inside the confirming transaction; warehouses, transfers with landed costs, exits with seven reasons, blind counts and opening counts (their rules are ported to the ERP: S13–S15); wallets, transfers and closing rules (S08); partner statements (S10); the daily ad-spend pull and its door (S24); statements and matching; scoped system tokens, signed deliveries, idempotency records; secrets typed in the site; the UI kit, 14 themes, the password eye, per-role menus | counter in place of batches; events for stock and money; general admin; courier company; label «الكل» | inventory-in/out screens, wallets, transfers, closing, profit, partners, fixed-cost screen — in S35, tables kept | any new feature on the inventory and finance screens from today (they are leaving) |
| ERP | — | built in S02–S29, starting from the files named in `03-build-plan.md` «What is ported, not rebuilt» | — | — |
| Workspace «تيم ذكي» | «مخزون التصنيع» (materials, units, suppliers, lots, recipes, production orders, counts, reports); the task door v1; the card door v2; approval forms «طلب مصروف» and «تحويل بين الصناديق»; the wheel math | a read-only export door for the move; an approved money form is delivered to the ERP; a token and a board per warehouse | «مخزون التصنيع», after its data has moved and the parallel week is clean (S35): read-only with «انتقل لنظام الإدارة العامة», its tables kept | new features on «مخزون التصنيع» from today |
| Command «مركز القيادة» | aggregates only; the capital map (stuck, idle, emergency fund, best next dollar); plans and envelopes; the decision queue with caps and a kill switch; the provider chain | reads capital, wallets, receivables, expenses, stock value from the ERP | its own derivation of capital from OMS facts, after the overlap check is clean | new capital features until S27 |
| Media buyer «مدير المهمات» | ad accounts, daily insights, product economics, the truth table, ChangeSets with approval; reads cost and «تكفي كم يوم» from the OMS door | unit cost, approved spend and profit per piece from the ERP; «تكفي كم يوم» stays on the OMS door | — | — |
| Replies: the live bot `zaki-chatbot` and system 7 `AIresponse` | both read products and `stock_status` from the OMS door and write orders through it; the bot's hidden rescue offers; system 7's signed outbox and PII guard | each asks the same door for one more field, «بيرجع إمتى» (`fields=restock`) | — | — |
| Pages «مدير صفحات الهبوط» | the OMS stays its only source of product, price and `availableStock`; the wheel; pixels with CAPI; system tokens made in its settings | none (check only) | — | — |
| Zaki Link | — (a remote-desktop app) | none | — | — |
| studio · trend · clipper · n8n | not read (no repository given) | an empty card each on «الربط»; n8n can consume the ERP's signed events later with no ERP change | — | — |
| wudooh-finance | ideas: balanced entries with reversal, receivable ageing, cash forecast | — | — | archived; read for ideas only |

## 9. The second pass (owner, 9/12 16:04): what it changed in the plan

1. **«مخزون التصنيع» was found in تيم ذكي.** The first pass looked for materials and recipes in the OMS only and reported them missing. They exist, built and tested, in Workspace. The plan now moves that ledger into the ERP (ported code, imported data) instead of writing a second one: D16, `03-build-plan.md` «What is ported, not rebuilt», S07, S11, S12, S15, S26, S31, S35, and the owner's word in 06 §o.
2. **The replies system that answers customers today is the bot** (`zaki-chatbot`), and system 7 reads the same OMS products door. «بيرجع إمتى» now travels through that one door for both, and the separate `erp-replies.v1` push is dropped (02 §10.4, S28).
3. **Office-money requests already live in Workspace.** The ERP does not build a request screen for staff; it receives the approved request (D17, S28).
4. **Pages and the bot already keep their OMS link in their own settings.** W15 is corrected.
5. **Opening counts already exist in the OMS** for stock and wallets; S15 and S31 start from them.
6. **«تكفي كم يوم» already has a door**; the media buyer keeps reading it (S27).
7. **Command's receivable ages are three buckets** (`0-7 · 8-14 · 15+`); `erp-command.v1` answers in those (02 §10.4).
8. **Zaki Link** is a remote-desktop app with no business data: nothing to link. **studio, trend, clipper, n8n** have no repository in this session: a card each, no step.
