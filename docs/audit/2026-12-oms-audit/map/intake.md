# intake — map

Area: every door an order or a customer message comes in by from outside the staff screens, and every message that goes out.
HEAD read: `7af334d` (working tree clean). Paths are relative to `src` unless they start with `/`.
«§» = the file was indexed (methods, guard, caller) but its body was not read line by line — see «ما لم أقرأه» in `findings.md`.

---

## 1. Screens

### 1.1 `/growth/telegram/orders` — «طلبات تلجرام»
- page: `app/(system)/(shell)/growth/telegram/orders/page.tsx` (`guardRoute('/growth/telegram/orders')`) · screen: `components/screens/TelegramOrdersScreen.tsx`
- permissions: `telegram.view` to see (else «ما عندك صلاحية تشوف طلبات تلجرام»); `telegram.manage` for the row actions and «دمج الأب سيل — تجربة»; `telegram.connect` for «الإعدادات».
- header
  - badge: «البوت متصل» / «البوت غير متصل» / «حالة البوت مش معروفة» ← `GET /api/telegram/status` (`telegram.view`)
  - «منتجات الأب سيل» → dialog `TelegramAliasesDialog`
  - «دمج الأب سيل — تجربة» (manage) → dialog `TelegramUpsellMergeDialog`
  - «الإعدادات» (connect) → link `/settings/links#telegram`
  - «تحديث» → reloads the list
  - fixed sentence: the nine labels a message must carry (رقم الطلب · تاريخ الطلب · إسم العميل · رقم الهاتف · عنوان العميل · إسم المنتج · إسم العرض · السعر · الكمية)
- tabs (with counts from the list's `extra`): «للمراجعة» (default) · «صارت طلبات» · «متجاهلة» · «الكل» ← `GET /api/telegram/messages` (`telegram.view`; the GET also releases expired upsell holds — known RV1908)
- toolbar: search «بحث بالاسم أو الهاتف أو المنتج أو رقم الطلب…»; pager
- row columns: تاريخ الطلب · العميل · الهاتف · العنوان · المنتج · العرض · السعر × الكمية · الحالة (صار طلب / للمراجعة / فشل / متجاهلة / قيد المعالجة + the review reason)
- row actions (all `disabled` while `busyId === row`)
  - «تعديل وترحيل» → dialog `TelegramCorrectDialog` → `POST /api/telegram/messages/[id]/correct` (`telegram.manage`)
  - «إعادة المعالجة» → `POST /api/telegram/messages/[id]/retry` (`telegram.manage`)
  - «تجاهل» → confirm «تتجاهل هالرسالة؟» (confirm «تجاهل») → `POST /api/telegram/messages/[id]/ignore` (`telegram.manage`)
  - fold «نص الرسالة»: the message as it arrived, source chat/topic, sender, arrival time, page name
- dialogs
  - «تعديل وترحيل» (`TelegramCorrectDialog.tsx`): eight text fields, one per label (تاريخ الطلب، إسم العميل، رقم الهاتف، عنوان العميل، إسم المنتج، إسم العرض، السعر، الكمية), all required; submit (loading) / cancel. Server: every field ≤1000 chars, blank refused by name, message must have no order and be NEEDS_REVIEW / FAILED / PENDING / IGNORED.
  - «أسماء المنتجات (الأب سيل والأسماء القديمة)» (`TelegramAliasesDialog.tsx`): list + form — «الاسم الوارد», product select «اختار المنتج», «عدد العبوات الإضافية», «سعر السطر», «العروض القديمة» rows («اسم العرض القديم» · «الكمية» · «السعر»), «احفظ» → `POST /api/telegram/upsell-products` or `PATCH /api/telegram/upsell-products/[id]` (`telegram.manage`); seed → `POST /api/telegram/upsell-products/seed`; read `GET /api/telegram/upsell-products` (`telegram.view`).
  - «دمج الأب سيل — تجربة» (`TelegramUpsellMergeDialog.tsx`): dry run first (`POST /api/telegram/upsell-merge`, preview), then confirm «نعم، نفّذ» → the same door with apply (`telegram.manage`). Known RV1904 (sequential, up to 500 messages).
- phone: `Rows` collapses to cards; the fold's summary has `min-h-11`; reason line `hidden md:block`.

### 1.2 `/growth/whatsapp/inbox` — «واتساب»
- page: `app/(system)/(shell)/growth/whatsapp/inbox/page.tsx` · screen: `components/screens/WhatsAppInboxScreen.tsx` · parts: `components/whatsapp/{Composer,ThreadView,MessageBubble,NewChatPanel,EmojiPicker,VoicePlayer}.tsx`, `chat-model.ts`
- permissions: `whatsapp.view` (else «ليس لديك صلاحية لعرض واتساب»); `whatsapp.send` for the composer, template, reactions, close/reopen, bot pause/resume; `whatsapp.assign` for «إسناد المحادثة»; `whatsapp.manage` for the bot card inside the «بوت الطلبات على واتساب» modal. Scope: `inboxScopeWhere(user)` (an ASSIGNED-scope agent sees hers and the unassigned). Country: «دول رقم الشركة» — in a store the number does not serve the list is empty with «الواتساب مش لهالمتجر … بدّل لمتجر دولة معلّمة لتشوف المحادثات».
- states of the whole screen: not connected («لم يتم ربط WhatsApp بعد») ← `GET /api/whatsapp/connection`; offline banner; polling 5 s → 15 s after a quiet minute (`useLiveRefresh`, `inbox-pace.ts`).
- list column
  - title «واتساب»; «محادثة جديدة» (icon; floating button on a phone) → `NewChatPanel`
  - search «بحث برقم أو اسم...» (server `q`)
  - chips «مفتوحة» · «غير مقروءة» (count) · «المسندة لي» · «مغلقة» ← `GET /api/whatsapp/conversations?status=&q=` (`whatsapp.view`)
  - row: avatar initials, name/number, last message with its kind icon, time, unread count («N غير مقروءة»), tags (bot hand-off «الزبون بدّه موظف — البوت ساكت هون»)
- thread column (opens on a row press; `?c=<id>` opens by id)
  - head: back (phone) «عد إلى المحادثات», name + number, «مُسندة إلى:» select («غير معين» + users ← `GET /api/whatsapp/users`, `whatsapp.assign`) → `POST /api/whatsapp/conversations/[id]/assign`; close / reopen → `PATCH /api/whatsapp/conversations/[id]` `{status}` (`whatsapp.send`); «خيارات المحادثة» (phone) → modal «معلومات الزبون»
  - messages ← `GET /api/whatsapp/conversations/[id]` (first page 200 newest; `?since=` poll; `?before=` «عرض الأقدم»); read mark → `POST /api/whatsapp/conversations/[id]/read`; media through `GET /api/whatsapp/messages/[id]/media`
  - reaction on a bubble → `POST /api/whatsapp/conversations/[id]/reactions` `{messageId, emoji}`
  - bot strip: «البوت وقف: …» / «الزبون طلب يحكي مع موظف» + «رجّع البوت» → `POST /api/whatsapp/conversations/[id]/bot` `{action:'resume'|'pause'}` (`whatsapp.send`)
  - foot
    - alert line (`sendError`) with «إعادة الإرسال» when a text send failed
    - window closed: the 24-hour sentence + «إرسال القالب المعتمد» → `POST /api/whatsapp/conversations/[id]/template` (or «لا قالب مسمّى بعد — يسمّيه المدير من إعدادات «بعد لا يرد»»)
    - window open: `Composer` — textarea «اكتب رسالة...» (Enter sends, Shift+Enter new line), «إيموجي», «إرفاق صورة», «إرفاق ملف», «إرسال» (disabled while `sending`) → `POST /api/whatsapp/conversations/[id]/messages` `{text}` / `POST …/media` (multipart `file`, `kind`, `caption`)
    - closed conversation: «المحادثة مغلقة — أعد فتحها للإرسال»; no send permission: «ليس لديك صلاحية لإرسال الرسائل»
- info column / modal «معلومات الزبون»: linked customer (needs `customers.view_basic` or `customers.view`), «الطلبات الأخيرة» (five, inside the viewer's own order envelope), «عميل غير مرتبط» / «لا يوجد عميل مرتبط»
- `NewChatPanel` («محادثة جديدة» — «اكتب رقم الزبون — بتفتح محادثته مباشرة»): «الرقم» (`+962 7X XXX XXXX`), «الاسم (اختياري)», list «محادثات موجودة» → `POST /api/whatsapp/conversations/start` (`whatsapp.send`)
- modal «بوت الطلبات على واتساب» → `components/settings/WhatsAppBotCard.tsx` (see 1.6)
- phone: `mobileView` list ⇄ chat (one column at a time), floating «محادثة جديدة», «رجوع إلى النظام» link; drafts are per conversation, in memory only.

### 1.3 `/growth/landing-chats` — «رسائل اللاندينج»
- page: `app/(system)/(shell)/growth/landing-chats/page.tsx` · screen: `components/screens/LandingChatsScreen.tsx`
- permissions: `whatsapp.view` to read, `whatsapp.send` to answer and to give the chat back to the bot. Scope: the whole company — `lib/inbox/landing-threads.ts` reads `{ companyId }` only (no store, no country, no «assigned» scope), though a thread row carries `countryId` / `storeId`.
- list: filter chips «الكل» · «غير مقروءة» · «بيد الموظفين»; search; row = initials, name/phone/«زائر», unread count, last message, «صفحة هبوط · فيها طلب», «· بيد الموظفين» ← `GET /api/landing-chats?filter=&q=`
- thread: lines CUSTOMER / BOT / STAFF / EVENT ← `GET /api/landing-chats/[id]?after=<seq>`; read mark → `POST /api/landing-chats/[id]/read`; order link (`OrderRef`) when the chat has an order; «رجّع للبوت» → `POST /api/landing-chats/[id]/bot` `{paused:false}`
- composer: ONE textarea for the whole screen, placeholder «اكتب رسالة...» / «اكتب رسالة... (بيوقف البوت بهالمحادثة)», max 2000, Enter sends; «إرسال» → `POST /api/landing-chats/[id]/messages` `{text}` (`whatsapp.send`; the first staff reply pauses that chat's bot)
- phone: list ⇄ chat (`mobileView`).

### 1.4 `/abandoned-carts` — «السلات المهجورة»
- page: `app/(system)/(shell)/abandoned-carts/page.tsx` · screen: `components/screens/AbandonedCartsScreen.tsx` · parts: `components/carts/cart-parts.tsx`, `components/screens/LeadsLane.tsx`
- permissions: `orders.view` to see (else «ما عندك صلاحية تشوف الطلبات — والسلات معها»); what a person may do on a cart is `cartPowers(user)` (`lib/abandoned-carts.ts:76-85`): work = `orders.contact_log` or `orders.confirm` or `orders.edit`; note = work or `orders.note`; assign = `orders.assign`; convert = work and `orders.create`; settings = `settings.edit`. Tab «ليدز الصفحات» needs `confirmation.pull` or `confirmation.supervise`.
- tabs: the word of the NEW status (`CART_STATUS_AR[NEW_STATUS].label`, with its count) · «كل السلات» (count) · «ليدز الصفحات» ← `GET /api/abandoned-carts` (context: company + store + country) / `GET /api/confirmation/leads` (another area); header button «تحديث»
- filters: الحالة (كل الحالات + each status with its count) · التاريخ (كل الأوقات / اليوم / آخر 7 أيام / آخر 30 يوم) · المنتج · المسؤول (الكل / المسندة لي / غير مسندة / people); search «بحث برقم الهاتف أو الاسم…»
- columns: آخر نشاط · الزبون · الهاتف · المدينة · المنتج · الصفحة · الحالة · المسؤول · المحاولات · «التفاصيل» (link to `/abandoned-carts/[id]`)
- row parts (`cart-parts.tsx`): WhatsApp link («واتساب غير متاح» when the number has no country code), «ما رد» → `PATCH /api/abandoned-carts/[id]` `{action:'no_answer'}`, status select («حالة السلة») → `PATCH …` , «حوّل لطلب» → the ordinary order form (`CreateOrderModal`, `POST /api/orders`) prefilled from the cart, then `POST /api/abandoned-carts/[id]/convert` `{orderId}`; chip «له طلب» when the customer already has one
- settings card (only with `settings.edit`): switch «حوّل السلات تلقائيًا لطلبات» → `PUT /api/abandoned-carts/settings` `{autoConvert}`; number «مدة الحفظ بالأيام» + «احفظ المدة» → `PUT /api/abandoned-carts/settings` `{retentionDays}`; read `GET /api/abandoned-carts/settings`; fixed sentence «السلات «غير مهتم» و«رقم غير صالح» و«طلب لحاله» بتنحذف بعد N يوم من آخر تعديل.»
- empty states: «ما في سلات بهالفلاتر» (action «امسح الفلاتر») · «ما في سلات جديدة» · «ما في سلات هون» · «ما في ليدز هلق»; row warning «نفس الرقم طلب نفس المنتج هالأسبوع — لا تتصل قبل ما تشوف الطلب.»
- phone: `Rows` cards.

### 1.5 `/abandoned-carts/[id]` — one cart
- page: `app/(system)/(shell)/abandoned-carts/[id]/page.tsx` · screen: `components/screens/AbandonedCartDetailScreen.tsx`
- header: customer name or «سلة بلا اسم», «سلة مهجورة من صفحة الهبوط — آخر نشاط …» ← `GET /api/abandoned-carts/[id]`
- facts: الهاتف · المدينة · المنتج · الصفحة · أول ظهور · آخر نشاط · المحاولات · المسؤول · موعد المتابعة · الطلب المرتبط (`OrderRef`); warning line «نفس الرقم طلب نفس المنتج هالأسبوع: <order> — شوف الطلب ق…» when the customer already has one
- actions: «ما رد», status select, «حوّل لطلب» (same parts as 1.4); «موعد المتابعة» (datetime-local) + «احفظ»; «المسؤول» select; note box «اكتب ملاحظة…» + «أضف ملاحظة» → all `PATCH /api/abandoned-carts/[id]`
- section «السجل والملاحظات»: the cart's activity lines («وصلت السلة من صفحة الهبوط», «اتصال وما رد», «صارت طلب تلقائيًا …», «الطلب التلقائي … انلغى — …», «الزبون طلب لحاله — …»); empty «لسا ما في شي بالسجل.»

### 1.6 `/settings/links` — «الربط» (one page, a card each)
- page: `app/(system)/(shell)/settings/links/page.tsx` · screen: `components/screens/LinksSettingsScreen.tsx` (sections `#whatsapp`, `#telegram`)
- WhatsApp section (`WhatsAppSettingsScreen.tsx`; `whatsapp.view` to see, `whatsapp.manage` to change)
  - connection status ← `GET /api/whatsapp/connection`; «اختبار الاتصال» → `POST /api/whatsapp/connection/test`; «إعادة الربط» → `POST /api/whatsapp/connection/reconnect`
  - `IntegrationFieldsCard` «القيم المطلوبة» (write-only secrets: access token, phone number id, app secret, verify token…) → `PUT /api/settings/integrations`, «مسح» (confirm) → `DELETE /api/settings/integrations`, test → `POST /api/settings/integrations/test` (per-setting permission `whatsapp.manage` / `telegram.connect`; installation-wide — known RV2525)
  - `WhatsAppCountriesCard` «دول رقم الشركة» (checkbox per country) → `PUT /api/settings/whatsapp-countries`
  - `WhatsAppAfterNoAnswerCard` «واتساب بعد «لا يرد»» (per country: agent's own WhatsApp or an approved template; «اسم القالب بميتا», «لغة القالب», «شو بينكتب بفراغات القالب») → `PUT /api/settings/whatsapp-after-no-answer`
  - `WhatsAppBotCard` «بوت الطلبات على واتساب»: switch «البوت شغّال», «اسم البوت», «الحرف على صورته», «الشخصية ومعلومات المتجر», per-product notes («المنتج» + «المعلومات»), «عنوان الخادم (متوافق مع OpenAI)», «اسم الموديل (اختياري)», «مفتاح الموديل» (write-only) → `PUT /api/whatsapp/bot` (`whatsapp.manage`); test → `POST /api/whatsapp/bot/test`; `WhatsAppBotSandbox` «جرّبه» («المنتج اللي بنجرّب عليه», «رسالة الزبون التجريبي», «إرسال») → `POST /api/whatsapp/bot/sandbox` (nothing written, nothing sent)
- Telegram section (`TelegramSettingsScreen.tsx`; `telegram.view` to see, `telegram.connect` to change)
  - card «حالة البوت» (rows TELEGRAM_BOT_TOKEN · الاتصال بواجهة Telegram API · TELEGRAM_WEBHOOK_SECRET · APP_URL) ← `GET /api/telegram/status`
  - card «تسجيل الويبهوك» → `POST /api/telegram/webhook/setup`
  - `TelegramSourcesCard` «المجموعات والمواضيع المرتبطة»: list (test / تعطيل·تفعيل / حذف) → `POST /api/telegram/sources/[id]/test`, `PATCH /api/telegram/sources/[id]` `{isActive}`, `DELETE /api/telegram/sources/[id]`; modal «إضافة مصدر تيليجرام» («Chat ID *», «اسم المجموعة», «Topic ID (اختياري)», «اسم الموضوع», «إلغاء» / «إضافة») → `POST /api/telegram/sources` (all `telegram.connect`)
  - card «ملاحظات مهمة»

### 1.7 `/settings/channels` — «قنوات الطلب»
- page: `app/(system)/(shell)/settings/channels/page.tsx` · screen: `components/screens/ChannelsScreen.tsx`
- add form: «اسم القناة», «المنصة» (select) → `POST /api/settings/channels` (`settings.edit`)
- list row: name, platform, switch «إيقاف»/«تفعيل», «تعديل» (inline «الاسم», «المنصة», «احفظ التعديل», «ألغِ التعديل») → `PATCH /api/settings/channels/[id]`; «حذف — لا طلبات عليها» → `DELETE /api/settings/channels/[id]`
- (the routes are settings' — another area; listed here because the screen is in this one.)

### 1.8 `/apps/store` — «متجر التطبيقات»
- page: `app/(system)/(shell)/apps/store/page.tsx` · screen: `components/screens/AppStoreScreen.tsx`
- list of registered apps ← `GET /api/apps` (`apps.view`); install / uninstall / enable (confirm) → `POST /api/apps/installs` `{appCode, action}` (`apps.manage`)
- modal «تسجيل تطبيق» («اسم التطبيق *», «الرمز *», «المطوّر», «عنوان الويبهوك *», «وصف», event checkboxes) → `POST /api/apps` (`apps.manage`); then modal «سرّ التوقيع» («يُعرض مرة واحدة فقط», «انسخ السرّ», «حفظته»)

### 1.9 `/apps/installed` — «التطبيقات المثبّتة»
- page: `app/(system)/(shell)/apps/installed/page.tsx` · screen: `components/screens/InstalledAppsScreen.tsx` + `components/apps/SystemTokensPanel.tsx`
- installed apps ← `GET /api/apps`; deliveries log with a status filter ← `GET /api/apps/deliveries?status=` (`apps.view`)
- `SystemTokensPanel` (only with `apps.tokens`): list, «اسم المفتاح», scope checkboxes (a scope the minter cannot grant is greyed «يحتاج «…» بنطاق كامل»), country / store binding, create → `POST /api/settings/system-tokens` (the key is shown once), revoke → `DELETE /api/settings/system-tokens` (settings' routes — another area).

### Order doors opened from other screens (in this area's API list)
- `components/orders/AiOrderModal.tsx` (orders screen, «طلب بالذكاء») → `POST /api/orders/ai-intake` (preview, then confirm)
- `components/orders/ImportOrdersDialog.tsx` → `GET /api/orders/import` (template) · `POST /api/orders/import`
- `components/orders/MigrateOrdersDialog.tsx` (owner only) → `POST /api/orders/import/migrate`
- `components/orders/ContactButtons.tsx` «واتساب OMS» → `POST /api/whatsapp/conversations/for-order` / `…/start`; asks `GET /api/whatsapp/here` first (`lib/whatsapp/here-client.ts`)
- `components/screens/AppErrorsScreen.tsx` → `GET /api/client-errors`

---

## 2. API routes

`METHOD path · route file (under app/api) · auth / permission checked · what it writes · UI caller`

### 2.1 Public (no session)
Every per-address limit below is keyed on `getClientIp(req)`, which answers the one word `local` for every visitor unless `TRUST_PROXY=true` (`lib/rate-limit.ts:201-209`). All limits live in the memory of one process.
| METHOD path | route file | auth / limit | writes | UI caller |
|---|---|---|---|---|
| POST /api/public/landing-pages/[slug]/orders | public/landing-pages/[slug]/orders/route.ts | none; `lp_order:<ip>` 10/10 min; soft Origin check | customer, order + items + activities, notification, `order.created` event, conversions (through `createPublicOrder`) | the in-repo landing page form (`components/landing/**`) |
| POST /api/public/landing-pages/[slug]/orders/[orderNumber]/add-product | …/add-product/route.ts | signed add-on token (30 min) + `lp_addon`/`lp_addon_ip` limits; `postOrderGate` twice (second under row lock) | `OrderAddOn`, `totalAmount` increment, activity | landing thank-you page |
| GET/OPTIONS /api/public/landing-pages/[slug]/meta | …/meta/route.ts § | none | nothing | landing page |
| GET /api/public/landing-pages/[slug]/media/[file] | …/media/[file]/route.ts § | none | nothing | landing page |
| POST /api/public/lp-view | public/lp-view/route.ts § | `lp_view` limits | a page-view counter | landing page |
| GET /api/public/media/[...parts] | public/media/[...parts]/route.ts | none; UUID + file-name regex; preview token optional | nothing (resizes with sharp on every `?w=` request) | storefront / landing images |
| POST /api/public/orders/[orderNumber]/post-order-offer | public/orders/[orderNumber]/post-order-offer/route.ts | signed add-on token + `post_order_offer` limits; `addPostOrderOffer` (row lock, once) | `OrderAddOn`, total | thank-you page |
| GET /api/public/store-logo/[storeId]/[file] | public/store-logo/[storeId]/[file]/route.ts § | none | nothing | storefront |
| POST /api/public/stores/[store]/cards | public/stores/[store]/cards/route.ts § | `store_cards` limit | nothing | storefront cart |
| POST /api/public/stores/[store]/orders | public/stores/[store]/orders/route.ts | none; `store_cart_order:<ip>`; products company+store+ACTIVE+price>0 | order (basket) via `createPublicOrder` | storefront cart checkout |
| POST /api/public/stores/[store]/products/[sku]/orders | …/products/[sku]/orders/route.ts | none; `store_order:<ip>` | order (one product) via `createPublicOrder` | storefront product page |
| POST /api/public/stores/[store]/quote | public/stores/[store]/quote/route.ts § | `store_quote` limit | nothing | storefront cart |
| POST /api/public/stores/[store]/reviews | public/stores/[store]/reviews/route.ts § | `review_ip`, `review_store` limits | a review (pending) | storefront |
| GET /api/public/stores/[store]/search | public/stores/[store]/search/route.ts § | `store_search` limit | nothing | storefront |
| POST /api/public/stores/[store]/track | public/stores/[store]/track/route.ts | phone AND order number both required; `track_ip` 20/10 min, `track_phone` 10/10 min | nothing; returns status only | storefront «تتبّع طلبك» |
| POST /api/public/verify-barcode/[id] | public/verify-barcode/[id]/route.ts | per-IP and per-store limits | nothing; returns `{genuine}` | product authenticity page |
| POST /api/public/verify-product/[publicId] · GET …/media/[file] | public/verify-product/** § | `verify_product` limits | nothing | product authenticity page |

### 2.2 Webhooks
| METHOD path | route file | auth | writes | UI caller |
|---|---|---|---|---|
| GET/POST /api/webhooks/whatsapp | webhooks/whatsapp/route.ts | GET: verify token; POST: `X-Hub-Signature-256` HMAC over the raw body (timing-safe, fail closed, no timestamp) + `wa-webhook` limit | conversation, messages, statuses; bot turn and media prefetch in `after()` | no UI caller (Meta) |
| POST /api/webhooks/telegram | webhooks/telegram/route.ts | `X-Telegram-Bot-Api-Secret-Token` (timing-safe, fail closed) + `tg-webhook` limit | `TelegramMessage`, then an order or a review line; owner «اوقف …» → `owner.stop_requested` event | no UI caller (Telegram) |
| POST /api/webhooks/pages/leads | webhooks/pages/leads/route.ts | HMAC of `<ts>.<body>` with a ±5 min window + `pages-leads` limit; the company is the product's; behind the store's «leads v2» switch | a lead, kept once | no UI caller (Zaki Pages) |
| ALL /api/webhooks/couriers/[token] | webhooks/couriers/[token]/route.ts | none — answers 410 to every method (the owner, 2/11) | nothing | no UI caller |

### 2.3 Systems door `/api/v1/**` (bearer `SystemToken`, hashed, scoped, per-token limit; envelope `V1Fault`)
| METHOD path | route file | scope (door) | writes | UI caller |
|---|---|---|---|---|
| POST /api/v1/orders | v1/orders/route.ts | `orders.create` (REPLIES) + Idempotency-Key | order via `createSystemOrder`; `IdempotencyRecord` | no UI caller (System 7) |
| GET /api/v1/orders/[id] | v1/orders/[id]/route.ts § | `orders.read` (REPLIES) | nothing | no UI caller |
| POST /api/v1/orders/[id]/amend | v1/orders/[id]/amend/route.ts | `orders.amend` + key; own order only (`source = caller.system`), editable only | customer row, order lines repriced, activity | no UI caller |
| POST /api/v1/orders/[id]/cancel | v1/orders/[id]/cancel/route.ts | `orders.cancel` + key | `endOrder` REJECTED | no UI caller |
| POST /api/v1/orders/[id]/notes | v1/orders/[id]/notes/route.ts § | `orders.note` + key | a note | no UI caller |
| GET /api/v1/orders/attribution | v1/orders/attribution/route.ts § | `orders.attribution.read` | nothing | no UI caller (media buyer) |
| GET /api/v1/customers/lookup | v1/customers/lookup/route.ts | `customers.lookup` (REPLIES) | nothing; returns exists / blacklisted / counts / delivered value | no UI caller |
| GET /api/v1/products | v1/products/route.ts § | `products.read` (REPLIES) | nothing | no UI caller |
| GET /api/v1/ad-spend | v1/ad-spend/route.ts § | `ads.spend.read` | nothing | no UI caller |
| GET /api/v1/command/snapshot | v1/command/snapshot/route.ts § | `command.read` | nothing | no UI caller |
| POST /api/v1/notify | v1/notify/route.ts § | `notify.send` + key (`containsCustomerData` refusal) | notifications | no UI caller |
| GET /api/v1/landing/health · stores · geo/[country] · products · products/[id] · quote | v1/landing/**/route.ts § | `products.read` (LANDING) | nothing | no UI caller (Zaki Pages) |
| POST /api/v1/landing/orders | v1/landing/orders/route.ts | `orders.create` (LANDING) + key | order via `takeLandingOrder` → `createPublicOrder`; may end the cart's automatic order first | no UI caller |
| GET /api/v1/landing/orders/[orderNumber] | …/[orderNumber]/route.ts | `orders.create` (LANDING) + the order's add-on token (72 h) | nothing | no UI caller |
| POST /api/v1/landing/orders/[orderNumber]/confirm · cancel · address · offer · follow-up · post-order-offer | …/[orderNumber]/*/route.ts | `orders.create` (LANDING) + key + add-on token | confirm (reserve, log, `order.confirmed`), `endOrder`, address, offer rewrite, follow-up, add-on | no UI caller |
| POST /api/v1/landing/abandoned-carts · …/[externalId]/recovered | v1/landing/abandoned-carts/** | `orders.create` (LANDING) + key | cart upsert (and its automatic order), cart closed | no UI caller |
| POST /api/v1/landing/chat/messages · GET …/chat/updates | v1/landing/chat/** § | `orders.create` (LANDING) (+ key on POST) | chat thread lines / nothing | no UI caller |

### 2.4 Staff routes (session)
| METHOD path | route file | permission | writes | UI caller |
|---|---|---|---|---|
| GET /api/telegram/messages | telegram/messages/route.ts § | `telegram.view` | releases expired upsell holds (RV1908) | TelegramOrdersScreen |
| POST /api/telegram/messages/[id]/correct | telegram/messages/[id]/correct/route.ts | `telegram.manage` + store scope | message text, audit, then processes it (may create an order) | TelegramCorrectDialog |
| POST /api/telegram/messages/[id]/retry | …/retry/route.ts | `telegram.manage` + store scope | releases expired holds, reprocesses (may create an order) | TelegramOrdersScreen |
| POST /api/telegram/messages/[id]/ignore | …/ignore/route.ts | `telegram.manage` + store scope | status IGNORED (guarded `updateMany`), audit | TelegramOrdersScreen |
| GET/POST /api/telegram/sources · PATCH/DELETE …/[id] · POST …/[id]/test | telegram/sources/** § | `telegram.view` / `telegram.connect` | source rows; a test message to Telegram | TelegramSourcesCard |
| GET /api/telegram/status | telegram/status/route.ts § | `telegram.view` | nothing | TelegramOrdersScreen, TelegramSettingsScreen |
| POST /api/telegram/upsell-merge | telegram/upsell-merge/route.ts § | `telegram.manage` | merges held upsell messages into orders | TelegramUpsellMergeDialog |
| GET/POST /api/telegram/upsell-products · PATCH …/[id] · POST …/seed | telegram/upsell-products/** § | `telegram.view` / `telegram.manage` | alias rows | TelegramAliasesDialog |
| POST /api/telegram/webhook/setup | telegram/webhook/setup/route.ts § | `telegram.connect` | registers the webhook at Telegram | TelegramSettingsScreen |
| GET /api/whatsapp/conversations | whatsapp/conversations/route.ts § | `whatsapp.view` + inbox scope + «here» | nothing | WhatsAppInboxScreen |
| GET /api/whatsapp/conversations/[id] | whatsapp/conversations/[id]/route.ts | `whatsapp.view` + inbox scope + «here» | nothing | WhatsAppInboxScreen |
| PATCH /api/whatsapp/conversations/[id] | same | `whatsapp.send` + inbox scope | status OPEN/CLOSED, audit | WhatsAppInboxScreen |
| POST /api/whatsapp/conversations/[id]/messages | …/messages/route.ts | `whatsapp.send` (in `sendOutboundMessage`) + inbox scope + served country + 24-h window + `wa-send` 30/min | sends to Meta, then message row, preview, bot paused STAFF_REPLIED, audit | WhatsAppInboxScreen |
| POST /api/whatsapp/conversations/[id]/media | …/media/route.ts | same (`sendOutboundMedia`) | upload + send, file kept, message row | WhatsAppInboxScreen |
| POST /api/whatsapp/conversations/[id]/reactions | …/reactions/route.ts | same (`sendOutboundReaction`) | reaction row | WhatsAppInboxScreen |
| POST /api/whatsapp/conversations/[id]/template | …/template/route.ts | same, window not required (`sendWindowTemplate`) | template sent, message row | WhatsAppInboxScreen |
| POST /api/whatsapp/conversations/[id]/assign | …/assign/route.ts § | `whatsapp.assign` | assignee | WhatsAppInboxScreen |
| POST /api/whatsapp/conversations/[id]/bot | …/bot/route.ts § | `whatsapp.send` | bot paused / resumed | WhatsAppInboxScreen |
| POST /api/whatsapp/conversations/[id]/read | …/read/route.ts § | `whatsapp.view` | `unreadCount = 0` | WhatsAppInboxScreen |
| POST /api/whatsapp/conversations/start | whatsapp/conversations/start/route.ts § | `whatsapp.send` | a conversation for a typed number | NewChatPanel, ContactButtons |
| POST /api/whatsapp/conversations/for-order | whatsapp/conversations/for-order/route.ts § | `whatsapp.view` | a conversation for an order's customer | ContactButtons |
| GET /api/whatsapp/here | whatsapp/here/route.ts | `whatsapp.view` | nothing | here-client (ContactButtons, EntryPicker) |
| GET /api/whatsapp/messages/[id]/media | whatsapp/messages/[id]/media/route.ts § | `whatsapp.view` | may fetch and keep the file | ThreadView |
| GET /api/whatsapp/users | whatsapp/users/route.ts § | `whatsapp.assign` | nothing | WhatsAppInboxScreen |
| GET /api/whatsapp/connection · POST …/test · POST …/reconnect | whatsapp/connection/** § | `whatsapp.view` / `whatsapp.manage` | connection status | WhatsAppSettingsScreen, inbox |
| GET/PUT /api/whatsapp/bot · POST …/test · POST …/sandbox | whatsapp/bot/** § | `whatsapp.view` / `whatsapp.manage` | bot settings (key sealed); nothing for test and sandbox | WhatsAppBotCard, WhatsAppBotSandbox |
| GET /api/landing-chats · GET …/[id] · POST …/[id]/read | landing-chats/** | `whatsapp.view`; company only (`tenantOf`) | read marks; the reader's LANDING_CHAT notices | LandingChatsScreen |
| POST /api/landing-chats/[id]/messages · POST …/[id]/bot | landing-chats/[id]/** | `whatsapp.send`; company only | staff line (the first one writes BOT_PAUSED and pauses that chat's bot) / BOT_RESUMED; audit | LandingChatsScreen |
| GET /api/abandoned-carts · GET …/summary | abandoned-carts/** § | `requireContext()` + `findVisibleCart` / `cartPowers` | nothing | AbandonedCartsScreen |
| GET/PATCH /api/abandoned-carts/[id] | abandoned-carts/[id]/route.ts | `requireContext()` + `findVisibleCart` (+ `cartPowers` inside `actOnCart`) | status, attempts («ما رد»), assignee, follow-up, notes | cart-parts, AbandonedCartDetailScreen |
| POST /api/abandoned-carts/[id]/convert | abandoned-carts/[id]/convert/route.ts | `requireContext()` + `cartPowers(user).convert` | cart CONVERTED → the given order of the same store | cart-parts |
| GET/PUT /api/abandoned-carts/settings | abandoned-carts/settings/route.ts § | GET: `requireContext()` + `cartVisibilityWhere(user)`; PUT: `settings.edit` | the auto-order switch, retention days | AbandonedCartsScreen |
| POST /api/orders/ai-intake | orders/ai-intake/route.ts | `orders.create` (+ `ai.assist` for the model read; `localOnly: true`) | preview: nothing; confirm: customer, order, activities, duplicates decision | AiOrderModal |
| GET/POST /api/orders/import | orders/import/route.ts § | `orders.create` | orders from a file (alert-only duplicates door) | ImportOrdersDialog |
| POST /api/orders/import/migrate | orders/import/migrate/route.ts § | `orders.import` | historical orders | MigrateOrdersDialog |
| GET/POST /api/apps | apps/route.ts | `apps.view` / `apps.manage` | an app (webhook address: must start with `https://`, nothing else is checked) + its sealed signing secret (returned once); audit | AppStoreScreen, InstalledAppsScreen |
| POST /api/apps/installs | apps/installs/route.ts | `apps.manage` | install / enable / disable / uninstall; audit | AppStoreScreen |
| GET /api/apps/deliveries | apps/deliveries/route.ts | `apps.view` | nothing (returns url, payload, response code, error of each delivery) | InstalledAppsScreen |
| POST /api/client-errors | client-errors/route.ts | any session; `client-errors:<user>` 120/10 min | `ClientError` rows | the app's error reporter |
| GET /api/client-errors | same | `audit.view` | nothing | AppErrorsScreen |

### 2.5 Background (no route)
- `lib/jobs/definitions/deliver-app-events.ts` — every 60 s: up to 50 due `AppDelivery` rows, oldest first, one at a time, 10 s timeout each; backoff 30 s · 2 min · 10 min · 1 h · 6 h, then FAILED.
- `lib/jobs/definitions/deliver-conversions.ts` — ad-platform conversions (§).
- `lib/jobs/definitions/convert-waiting-carts.ts` — carts with a name and a phone become orders (twenty a run, behind the company's switch).
- `lib/whatsapp/bot/engine.ts › botAfterInbound` — runs in the webhook's `after()`, 4 s debounce, one turn at a time per conversation (`botBusyUntil`).
- The worker (`scripts/worker.ts`, `lib/jobs/tick.ts`) runs every job in ONE loop, one after another.
