=====================================================================

# storefront — map

Legend: `→` calls · permission = the check in the route file · «(script)» = labels pulled by script, body not read line by line. No screen of this area uses `useIsPhone`; phone layout is Tailwind `md:` only (icon buttons `min-h-11 min-w-11 md:min-h-0`; tables mark `primary` columns for the phone card). Public pages are phone-first CSS.

## A. Staff screens

### A1. `/store` · `src/app/(system)/(shell)/store/page.tsx` · `StoreAdminScreen` (`src/components/store-admin/StoreAdminScreen.tsx`, tabs from `src/lib/store-admin.ts`) · route perms `storefront.view | storefront.manage | geo.manage` (`route-registry.ts:354`), `guardRoute('/store')` · address form `/store?tab=<front|content|address>&sec=<section>`
- no `tab` → `StoresScreen.tsx`, title «المتجر». Reads `GET /api/growth/stores`.
  - header button «أدِر «<store>»».
  - one card per store: badge/switch «مفتوح» / «مغلق» → `PATCH /api/geo/stores/<id>`; closing asks «إغلاق متجر «…»؟» («أغلقه» / «إلغاء»).
  - fields «سطر تعريفي» (text), «نبذة عن المتجر» (textarea) → «احفظ الوصف» → `PATCH /api/geo/stores/<id>`.
  - numbers «منتجات معروضة» · «صفحات منشورة مخفية»; health marks «الشعار» · «صفحات السياسات» · «التحقق من النطاق» / «بلا نطاق خاص» · «منتج معروض واحد على الأقل».
  - single-product store: «حوّله لمتعدد المنتجات» (asks «تحويل «…» لمتعدد المنتجات؟»); select «صفحة الواجهة» («— لم تُختر بعد —»; suffixes «(بلا منتج)» «(غير منشورة)» «(لها نطاق خاص)») → `PATCH /api/growth/storefronts {storeId, landingPageId}`.
  - «أدِر هالمتجر» → `POST /api/context {countryId, storeId}` then the tabs; «افتح المتجر» (`/s/<slug>`); «انسخ الرابط»; links «الصفحة الرئيسية» · «القالب والألوان» · «الشعار والأيقونة».
  - (`/api/geo/**`, `/api/growth/**`, `/api/context` belong to other areas; not audited.)
- tab «الواجهة» (`front`; `storefront.view` / `storefront.manage`)
  - `home` «الصفحة الرئيسية» → `StoreDesignScreen.tsx`: `GET /api/store/design`; block builder + «تراجع»/«إعادة»; «حفظ» → `PUT /api/store/design {sections}` (`storefront.manage`) → «حُفظت المسوّدة — لم يتغيّر شيء عند الزبون بعد»; «نشر» → asks «نشر الصفحة الرئيسية؟» → `PUT` then `POST /api/store/design` (`storefront.publish`) → «نُشرت — هذا ما يراه الزبون الآن»; link «المنشورة»; warning «واجهة هذا المتجر مطفأة — …»; images → `POST /api/store/design/image`.
  - `look` «القالب والألوان» → `StoreThemeScreen.tsx`: `GET /api/store/theme` + `GET /api/store/templates`. Inner tabs «معرض القوالب» · «عام» · «الترتيب» · «الترويسة والتذييل» · «إعدادات المنتج» · «الدفع» · «شريط السلة السفلي» (hidden when the cart bar does not apply) · «صورة الغلاف». Bar: «انشر» → `window.confirm('سينتقل شكل المتجر إلى هذه المسوّدة ويراه كل زبون الآن — …')` → `POST /api/store/theme` (`storefront.publish`); «تراجع» / «إعادة» / «أرجِع للمحفوظة»; «احفظ المسوّدة» (enabled when dirty) → `PATCH /api/store/theme` (`storefront.manage`); «النسخة السابقة» → `PUT /api/store/theme` (`storefront.publish`, one press). Gallery: «ثبّته كمسوّدة» → `POST /api/store/templates` (asks «هالتثبيت بيستبدل مسودة الصفحة الرئيسية المحفوظة بالكامل — متأكد؟»). «المعاينة الحقيقية — ست صفحات من المسوّدة» → `POST /api/store/preview`. Tab «الدفع»: the order form's fields, each with show/required switches (e.g. «هاتف بديل» يظهر بالنموذج), drag to order («اسحب الحقل لترتيبه»). Cover upload → «رُفعت الصورة — اضغط «احفظ المسوّدة» لتثبيتها». (Most of the 1628 lines not read.)
- tab «المحتوى» (`content`)
  - `pages` «الصفحات والسياسات» → `StorePagesScreen.tsx`: `GET /api/store/pages`; «صفحة جديدة» → `POST /api/store/pages`; row: «منشورة» / «مسوّدة», «افتحها كما يراها الزبون», «تحرير» / «إغلاق», «حذف» (asks «حذف «…»؟» / «احذف») → `DELETE /api/store/pages/<id>`; editor: «العنوان», «الرابط (slug)» («أحرف إنجليزية صغيرة وأرقام وشرطات»), «النصّ» (plain text), checkbox «منشورة — يراها الزبون», «إلغاء», «حفظ» → `PATCH /api/store/pages/<id>`; a warning lists the ad-review pages still in draft.
  - `reviews` «الآراء» → `StoreReviewsScreen.tsx`: `GET /api/reviews?…`; filters «الحالة», «بحث» («اسم أو محافظة أو كلمة من النص»); row: «مشتري مؤكَّد», text, first name · city; «نشر» → `PATCH /api/reviews/<id>`; «إخفاء» → «سبب الإخفاء — مطلوب، ويُسجَّل» + «تفصيل (اختياري)» → «إخفاء وتسجيل السبب» → `PATCH /api/reviews/<id>`; «تراجع»; select «مصدر آراء المنتج» → `PUT /api/reviews/mode {productId, mode}`; pager «السابق» / «صفحة N من M» / «التالي». Writes need `storefront.manage`.
  - `menus` «القوائم» → `StoreMenusScreen.tsx`: `GET /api/store/menus`; item: title («العنوان الذي يقرأه الزبون»), target select (incl. «رابط خارجي…»), «حرّكه لأعلى» / «حرّكه لأسفل» / «حذف», toggle «يظهر — اضغط للإخفاء» / «مخفي — اضغط للإظهار»; «أضف عنصراً»; «احفظ «<menu>»» → `PUT /api/store/menus?key=<key>`.
  - `search` «البحث والفلاتر» → `StoreSearchScreen.tsx`: `GET /api/store/search`; «كلمات المتجر»: pairs «الكلمة» / «وتعني أيضاً», «حذف الزوج N», «أضف زوجاً»; «خصائص كل فئة»: «أضف حقلاً», «الاسم الظاهر», «النوع» («اختيار واحد» · «اختيار متعدّد» · «رقم» · «نصّ (يُعرض ويُبحَث، ولا يُصفّى به)»), «الوحدة» («مل · غم · سم»), «الخيارات، مفصولة بفاصلة», «حذف حقل …»; «احفظ البحث» → `PUT /api/store/search`.
  - `languages` «اللغة» → `StoreLanguagesScreen.tsx`: `GET /api/store/language`; «اللغة الافتراضية»; «تراجع»; «حفظ اللغة» → `PUT /api/store/language`.
- tab «العنوان» (`address`)
  - `domain` «الدومين» (`storefront.view` / `storefront.domain`) → `StoreDomainScreen.tsx`: `GET /api/store/domain`; field «النطاق»; «اربط النطاق» → `PUT /api/store/domain {domain}`; «تحقّق الآن» → `POST /api/store/domain`; «افصل النطاق» (asks «فصل النطاق؟» / «افصله») → `PUT {domain:''}`; cards «عنوان متجرك الآن» («نطاقك» / «العنوان الداخلي», copy), «حالة التحقّق» («متحقَّق» / «فشل» / «بانتظار»; «ملكية النطاق (سجل TXT)», «توجيه النطاق إلينا», «شهادة SSL»), «السجلّات المطلوبة» (copy «النوع» «الاسم» «القيمة»).
  - `routes` «المسارات» → `StoreRoutesScreen.tsx`: `GET /api/store/redirects`; «تحويل جديد» → «من (المسار القديم)», «إلى», «النوع» («302 — مؤقّت» / «301 — دائم»), «إلغاء», «أضف» → `POST /api/store/redirects`; suggestions («اقتراح ينتظر قرارك»): «حوّلها» → `PATCH /api/store/redirects/<id> {accept:true}`, «تجاهل» (asks «تجاهل هذا الاقتراح؟») → `DELETE`; table «من» «إلى» «النوع» «الزيارات» «الحالة» («يعمل» / «موقوف») «إجراءات»: «أوقفه» / «شغّله» → `PATCH`, «حذف» (asks «حذف التحويل من …؟» / «احذف») → `DELETE /api/store/redirects/<id>`. Writes need `storefront.manage`.

### A2. `/store/landing-pages` · `…/store/landing-pages/page.tsx` · `LandingPagesScreen.tsx` · route perm `landing_pages.view`
- reads `GET /api/landing-pages?limit=100`, `GET /api/products`.
- header: «اعرض كل الصفحات المنشورة» (asks «اعرض كل الصفحات المنشورة؟» / «اعرضها كلها») → `POST /api/landing-pages/show-all {storeId}` (`landing_pages.edit`); «مكتبة القوالب»; «إنشاء صفحة هبوط» → `CreateWizard` (script) → `POST /api/landing-pages` (`landing_pages.create`); link «تحليلات الصفحات حسب الفترة والجهاز والحملة ←».
- table: «المنتج» · «عنوان الصفحة» · «الرابط» · «نشط» (toggle «نشر» / «إلغاء النشر», badges «منشورة» / «مسودة», «في المتجر») · «أُنشئت» · «إجراءات»: «عرض», «تعديل», «انسخ الصفحة» → `POST …/<id>/duplicate` (`landing_pages.create`), «معاينة» → `POST …/<id>/preview-token`, «أظهِرها في المتجر» / «أخفِها من المتجر» → `PATCH …/<id> {showInStore}` (`landing_pages.edit`), «نسخ الرابط», «حذف».
- publish toggle: asks `publishQuestion` → `PATCH /api/landing-pages/<id> {isPublished}` (`landing_pages.publish`).
- dialog «تأكيد الحذف»: «حذف صفحة الهبوط «…»؟ الطلبات القديمة المربوطة فيها بتضل بالطلبات.» → «إلغاء» / «حذف نهائي» → `DELETE /api/landing-pages/<id>` (`landing_pages.delete`).

### A3. `/store/landing-pages/[id]` · `…/[id]/page.tsx` · `LandingPageDetailScreen.tsx` · `landing_pages.view`
- header: «رجوع», badge «منشورة» / «مسودة», title «تحرير صفحة الهبوط», «المحرّر», copy-page (`POST …/duplicate`), «نشر الصفحة» / «إلغاء النشر» → `PATCH {isPublished}` with NO question (A-101).
- form card: «اسم الصفحة»; «الرابط (slug)» (lower-cased; server `validateSlug` + uniqueness); «نطاق خاص (اختياري)» with badge «متحقَّق» / «غير متحقَّق بعد» and «تحقّق الآن» → `POST …/domain` (`landing_pages.edit`; records from `GET …/domain`); «المنتج المرتبط» (picker, «— بلا منتج —»); «حفظ التعديلات» → `PATCH /api/landing-pages/<id> {name, slug, productId, domain}` (`landing_pages.edit`) → «تم الحفظ».
- card «ملف HTML»: «رفع ملف HTML» (.html ≤ 2MB) → `POST …/html` (multipart).
- card «نموذج الطلب» («نموذج الطلب مفعل», information only) · card «عروض المنتج» (link «إدارة عروض هذا المنتج»).
- card «المنتجات المقترحة بعد الطلب»: picker «— اختر منتجًا —» + «إضافة» → `POST …/recommendations`; row: short line input → `PATCH …/recommendations/<recId> {blurb}`; «حذف» → `DELETE …/recommendations/<recId>`.
- card «الرابط العام» («نسخ»; link to the performance board) · card «معاينة آمنة» (iframe through `POST …/preview-token`).

### A4. `/store/landing-pages/[id]/editor` · `…/editor/page.tsx` · `LandingPageEditorScreen.tsx` + `src/components/landing-editor/**` · open `landing_pages.view`, save `landing_pages.edit`, publish `landing_pages.publish`
- reads `GET /api/landing-pages/<id>`, `GET /api/offers?productId=…`, `GET …/recommendations`.
- header: back button «Landing Pages» (no unsaved check); badge «منشورة» / «مسودة»; mark «تغييرات غير محفوظة»; mode «مصمّم البلوكات» / «HTML»; «تراجع» (Ctrl+Z) / «إعادة» (Ctrl+Shift+Z); «حفظ كمسودة» (published) / «حفظ» → `PUT …/content`; «معاينة» → `POST …/preview-token`; «نشر التعديلات» (only when published and the server says `hasUnpublished`) → [`PUT …/content` if dirty] + `POST …/content`; «نشر» / «إلغاء النشر» → asks `publishQuestion` → [`PUT …/content` when publishing] + `PATCH /api/landing-pages/<id> {isPublished}`; «النسخة السابقة» → `PATCH …/content`.
- blocks mode: `BlockBuilder` (script): sections, template picker (asks «استبدال الصفحة بـ«…»؟»), theme, `AfterOrderPanel` (→ `GET …/after-order`), `AiCopyPanel`, `StoreCheckoutNote`, fonts (`FontUploader` → `/api/stores/fonts`).
- HTML mode: «اكتب الـHTML بالذكاء الاصطناعي» (prompt buttons), «إدراج», «متغيرات» → «إدراج متغير», «الصور» → «رفع صورة» → `POST …/image`; html/css code areas (line count, «ملء الشاشة» / «تصغير المحرر»); «معاينة مباشرة» (iframe `sandbox="allow-scripts"`, «تحديث»); «إعدادات الصفحة»: «عرض الصفحة» («ملء الشاشة» / «عرض محدود»), «أقصى عرض (px)», «لون الخلفية», «اتجاه النص», «الخط الافتراضي»; «التتبع والإعلانات» → «إدارة البكسلات من الإعدادات ←».

### A5. `/store/landing-pages/library` · `…/library/page.tsx` · `LandingLibraryScreen.tsx` (script) · `landing_pages.view`
- «المعاينة بمنتج» (picker), «الأسلوب» (select), «بحث بالاسم»; grid «القوالب»; modal «معاينة <name>»: «كمبيوتر» / «موبايل», «الخط» «الألوان» «القسم والأسلوب», «استخدم هالقالب» (opens the wizard for a NEW page), «اكتبها بالذكاء الاصطناعي بهالقالب», «الوصف للذكاء الاصطناعي», «شوف كمان». No write.

## B. Public pages (no session; `force-dynamic` unless said)
- B1 `/lp/[slug]` · `src/app/lp/[slug]/page.tsx` · `LandingPageView` → `OrderForm`, `LandingFormBridge`, `BrowserVisit`, `LandingTrackingPixels`. `?c=` campaign, `?p=` seller preview. With `LP_PAGE_CACHE=1` the proxy serves `/lp-cached/[slug]` (`revalidate = 60`). `/lp/[slug]/raw` (route) serves an uploaded HTML page sandboxed.
  - `OrderForm` («نموذج الطلب»; header «اطلب الآن» → «طلبك»): offer chooser (radios «👇 اختر الكمية», or cards «اختر هذا العرض» / «✓ العرض المختار», or select «العرض المختار»; « توصيل مجاني»); fields per the store's «الدفع»: name («اكتب اسمك الكامل»), phone (per-country rule, Arabic digits accepted), «رقم هاتف بديل», city picker («اختر المدينة أو الولاية», «ابحث عن المحافظة أو المدينة…», «لا توجد نتائج مطابقة»), address («المنطقة، الشارع، أقرب علامة مميزة»), notes («أي تفاصيل إضافية»), hidden honeypot `website`; submit → `POST /api/public/landing-pages/<slug>/orders` (or the `endpoint` prop). After: «تم تسجيل طلبك بنجاح», number, «تدفعه عند الاستلام», WhatsApp button («أكّد طلبك على واتساب»), after-order offer (`ThankYouOfferCard` → `POST /api/public/orders/<orderNumber>/post-order-offer`), recommendations «أضف إلى طلبي» → `POST /api/public/landing-pages/<slug>/orders/<orderNumber>/add-product`, «⏳ العرض متاح لمدة …», «انتهت مهلة الإضافة على هذا الطلب — حكي معنا وبنزيدها لك.». Errors «تعذر إرسال الطلب، حاول مرة أخرى» / «تعذر الاتصال بالسيرفر، تحقق من الإنترنت وأعد المحاولة».
  - `BrowserVisit` → `POST /api/public/lp-view`.
- B2 `/lp/design-preview/[design]` · `DesignPreview` — a design drawn for the library frames.
- B3 `/s/[store]` · `src/app/s/[store]/page.tsx` — a single-product store draws its front landing page; otherwise the shop home (`PageBlocks`, `ProductCard`, `StoreHero`, `CategoryNav`) in `StorefrontShell` (search, «السلة», menus, footer).
- B4 `/s/[store]/shop` — the shelf (24 a page of at most 60 read), `CategoryNav`, `FilterSheet` («تصفية (N)», «من … إلى …», «امسح التصفية»), search → `GET /api/public/stores/<store>/search`; `RecentlyViewed` → `POST /api/public/stores/<store>/cards`.
- B5 `/s/[store]/p/[sku]` — a landing page shown in the shop (`LandingPageView`, `inStore`) or `BrandProductPage`; `OrderForm` with `endpoint=/api/public/stores/<store>/products/<sku>/orders`; add to cart (`useCart`, `localStorage` `zaki.cart.<slug>`).
- B6 `/s/[store]/cart` · `CartView`: «سلتك فارغة» / «تصفّح المتجر»; lines (name, «N مجاناً», «الكمية», «إزالة»); «المجموع» from `POST /api/public/stores/<store>/quote` («جارٍ الحساب…»); «الدفع عند الاستلام — لا شيء يُدفع الآن.»; «إتمام الطلب».
- B7 `/s/[store]/checkout` · `CheckoutForm`: «الاسم الكامل», «رقم الهاتف», «رقم هاتف بديل», «المحافظة» («اختر المحافظة»), «العنوان بالتفصيل», «ملاحظة للمندوب» (per the store's «الدفع»), honeypot; «المطلوب عند الاستلام»; submit (text from the theme; «جارٍ الإرسال…») → `POST /api/public/stores/<store>/orders` → `/s/<store>/thanks?o=<number>`; errors `role="alert"`.
- B8 `/s/[store]/thanks` — echoes `?o=`; `CartThankYouOffer` (offer kept in sessionStorage; «تم تحديث الإجمالي بعد الإضافة: …»).
- B9 `/s/[store]/track` · `TrackForm`: «رقم الهاتف», «رقم الطلب», «تتبّع الطلب» → `POST /api/public/stores/<store>/track`; result «مراحل الطلب», «طلب <number> — بتاريخ …», «قيّم المنتج». `noindex`.
- B10 `/s/[store]/r/[token]` · `RatingForm`: «تقييمك» (1–5), «رأيك بالمنتج», «اسمك الأول», «محافظتك», «موافق على نشر رأيي على صفحة المنتج.», «إرسال التقييم» → `POST /api/public/stores/<store>/reviews`; «شكراً لك — وصلنا تقييمك.».
- B11 `/s/[store]/pages/[slug]` (a policy page, plain text) · `/s/[store]/sitemap.xml` (route).
- B12 `/v/[slug]` and `/verify/p/[publicId]` · `ProductVerifyView` → `POST /api/public/verify-product/<publicId>`; `/verify/[id]` · `VerifyBarcodeView` → `POST /api/public/verify-barcode/<storeId>` (answers `{genuine}`). Not read line by line.

## C. API routes (route files under `src/app/api/`)

Staff — session + company + current store, then the permission named:

| METHOD path | route file | permission | writes | UI caller |
|---|---|---|---|---|
| GET /api/landing-pages | landing-pages/route.ts | landing_pages.view | — | LandingPagesScreen |
| POST /api/landing-pages | landing-pages/route.ts | landing_pages.create | landingPage.create | CreateWizard |
| GET /api/landing-pages/[id] | landing-pages/[id]/route.ts | landing_pages.view | — | Detail, Editor |
| PATCH /api/landing-pages/[id] | same | landing_pages.edit; landing_pages.publish for `isPublished` | landingPage.update; redirect suggestion; cache refresh | List, Detail, Editor |
| DELETE /api/landing-pages/[id] | same | landing_pages.delete | landingPage.delete (cascade: views, recommendations; SetNull: orders, campaigns) | List |
| PUT …/[id]/content | [id]/content/route.ts | landing_pages.edit | draft or live columns | Editor |
| POST …/[id]/content | same | landing_pages.publish | publishes the draft | Editor |
| PATCH …/[id]/content | same | landing_pages.publish | reverts to the previous copy | Editor |
| GET · POST …/[id]/domain | [id]/domain/route.ts | view · edit | landingPage.update | Detail |
| POST …/[id]/duplicate | [id]/duplicate/route.ts | landing_pages.create | landingPage.create, recommendations.createMany | List, Detail |
| POST …/[id]/html | [id]/html/route.ts | landing_pages.edit | the page's HTML | Detail |
| POST …/[id]/image | [id]/image/route.ts | landing_pages.edit | a stored image | Editor |
| POST …/[id]/preview-token | [id]/preview-token/route.ts | landing_pages.view | — | List, Detail, Editor |
| GET · POST …/[id]/recommendations | [id]/recommendations/route.ts | view · edit | recommendation.create | Detail, Editor |
| PATCH · DELETE …/recommendations/[recId] | …/[recId]/route.ts | landing_pages.edit | update · delete | Detail |
| GET …/[id]/after-order | [id]/after-order/route.ts | landing_pages.view + offers.view | — | AfterOrderPanel |
| POST /api/landing-pages/show-all | show-all/route.ts | landing_pages.edit | landingPage.updateMany | List |
| GET · PATCH · POST · PUT /api/store/theme | store/theme/route.ts | view · manage · publish · publish | store.update (themeDraft · theme + themePrevious) | StoreThemeScreen |
| GET · PUT · POST /api/store/design | store/design/route.ts | view · manage · publish | store.update (homeDraft · homeLive) | StoreDesignScreen |
| POST /api/store/design/image | store/design/image/route.ts | storefront.manage | a stored image | StoreDesign / StoreTheme |
| GET · POST /api/store/templates | store/templates/route.ts | view · manage | store.update (drafts) | StoreThemeScreen |
| POST /api/store/preview | store/preview/route.ts | storefront.view | — | StoreThemeScreen frame |
| GET /api/store/photos | store/photos/route.ts | storefront.view | — | SlidesField (not verified) |
| GET · PUT /api/store/menus | store/menus/route.ts | view · manage | storeMenu.upsert | StoreMenusScreen |
| GET · POST /api/store/pages | store/pages/route.ts | view · manage | storePage.create | StorePagesScreen |
| PATCH · DELETE /api/store/pages/[id] | store/pages/[id]/route.ts | storefront.manage | update · delete | StorePagesScreen |
| GET · PUT /api/store/search | store/search/route.ts | view · manage | store.update, category.update | StoreSearchScreen |
| GET · PUT /api/store/language | store/language/route.ts | view · manage | store.update | StoreLanguagesScreen |
| GET · PUT · POST /api/store/domain | store/domain/route.ts | view · domain · domain | store.update | StoreDomainScreen |
| GET · POST /api/store/redirects | store/redirects/route.ts | view · manage | storeRedirect.create | StoreRoutesScreen |
| PATCH · DELETE /api/store/redirects/[id] | store/redirects/[id]/route.ts | storefront.manage | update · delete | StoreRoutesScreen |
| GET /api/reviews | reviews/route.ts | storefront.view | — | StoreReviewsScreen |
| PATCH /api/reviews/[id] | reviews/[id]/route.ts | storefront.manage | the review's state (through the library) | StoreReviewsScreen |
| PUT /api/reviews/mode | reviews/mode/route.ts | storefront.manage | the product's review source (through the library) | StoreReviewsScreen |
| GET · POST /api/stores/fonts | stores/fonts/route.ts | landing_pages.edit | storeFont.upsert | FontUploader |
| PATCH · DELETE /api/stores/fonts/[id] | stores/fonts/[id]/route.ts | landing_pages.edit | updateMany · delete | FontUploader |
| GET /api/store-fonts/[store]/[file] | store-fonts/[store]/[file]/route.ts | none (public font file) | — | public pages' fonts |
| GET /api/media/[...key] | media/[...key]/route.ts | session + same company | — | staff images |
| GET · POST · DELETE /api/preview | preview/route.ts | SUPER_ADMIN only | the preview-as-user state | admin area (outside this area) |

Public — no session (limits are in memory, keyed on the client IP):

| METHOD path | protection | writes | UI caller |
|---|---|---|---|
| POST /api/public/landing-pages/[slug]/orders | `lp_order:<ip>` 10/10 min; honeypot; one slot per phone per page for 5 min | the order (`createPublicOrder`) | OrderForm |
| POST /api/public/landing-pages/[slug]/orders/[orderNumber]/add-product | signed 30-min token; 30/10 min per IP; 5/30 min per order | order.update, orderAddOn.create, orderActivity.create, landingPage.update | OrderForm recommendations |
| POST /api/public/orders/[orderNumber]/post-order-offer | signed token; 30/10 min per IP; 3/30 min per order | the order (through the post-order library) | ThankYouOfferCard |
| GET /api/public/landing-pages/[slug]/meta | none | — | no UI caller |
| GET /api/public/landing-pages/[slug]/media/[file] | none | — | page images |
| POST /api/public/lp-view | 60/min per IP per page; 1200/min per page when the IP is unknown | one view row (upsert) + `viewsCount` | BrowserVisit |
| GET /api/public/media/[...parts] | none (resizes on `?w=`) | — | images (`srcset`) |
| GET /api/public/store-logo/[storeId]/[file] | none | — | header logo |
| POST /api/public/stores/[store]/orders | `store_cart_order:<ip>` 10/10 min; phone slot | the order | CheckoutForm |
| POST /api/public/stores/[store]/products/[sku]/orders | `store_order:<ip>` 10/10 min; phone slot | the order | OrderForm on the shop's product page |
| POST /api/public/stores/[store]/quote | 120/min per IP | — | useCart |
| POST /api/public/stores/[store]/cards | 60/min per IP | — | RecentlyViewed |
| GET /api/public/stores/[store]/search | 120/min per IP | — | shop search |
| POST /api/public/stores/[store]/track | 20/10 min per IP; 10/10 min per phone | — | TrackForm |
| POST /api/public/stores/[store]/reviews | signed link; 10/10 min per IP; 60/10 min per store | a review (PENDING) | RatingForm |
| POST /api/public/verify-barcode/[id] | 20/min per IP; 600/min per store | — | VerifyBarcodeView |
| POST /api/public/verify-product/[publicId] | 20/min per IP; 600/min per page | — | ProductVerifyView |
| GET /api/public/verify-product/[publicId]/media/[file] | none | — | verify page images |

Map caveats: permission and «writes» cells for routes listed under «ما لم أقرأه» come from a grep of each route file (`requirePermission(...)`, `db.*.create|update|delete`), not from a line-by-line read; callers marked «not verified» were matched by file name only.
