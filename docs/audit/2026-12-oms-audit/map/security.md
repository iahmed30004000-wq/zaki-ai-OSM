> Written by the security auditor in Arabic and kept as written. Part ج of the original (the table of every API handler) is [`api-routes.md`](api-routes.md).

# security — الخريطة

المستودع: `the repository` (قراءة فقط). كل المسارات تحت `src/`.

ثلاثة أجزاء:

- **أ.** شاشات الدخول والحساب والإدارة (الرابط · ملف الصفحة · مكوّن الشاشة · المفتاح · البطاقات ← الحقول ← الأزرار ← النوافذ · فروق الموبايل).
- **ب.** اختلاف مفتاح الشاشة عن مفتاح بابها (السؤال ٨) — كل الحالات يلّي طلّعها السكريبت، وأيّها انقرا باليد.
- **ج.** جدول كل أبواب الـAPI: 517 ملف `route.ts` ← 766 معالج (سطر لكل `METHOD path`).

## كيف بتنعرف هوية المتصل (ملخّص مقروء باليد)

| الشي | وين | شو بيعمل |
|---|---|---|
| الجلسة | `lib/auth.ts` | كوكي `salesflow_session` (JWT HS256 بـ`JWT_SECRET`، httpOnly، SameSite=Lax، Secure بالإنتاج). كل طلب بيتأكد من قفلين بقاعدة البيانات: `user.tokenVersion === tv` وصف `user_sessions` (`sid`) مش ملغي. `requireAuth` بيرفض أي حالة غير ACTIVE. |
| الصلاحية | `lib/authorization.ts` · `lib/permissions-core.ts` | `requirePermission(key)` / `can` / `getPermissionScope`. SUPER_ADMIN = وصول كامل. صفوف الدور + استثناءات المستخدم (DENY/ALLOW). |
| الشركة | `lib/auth.ts › tenantOf` | من الجلسة فقط. ولا باب بياخد `companyId` من الطلب. |
| الدولة والمتجر | `lib/geo-context.ts › requireContext` | كوكي موقّع `salesflow_ctx` (JWT فيه `{u,c,s}` مربوط بالمستخدم) وبينفحص بـ`validateSelection` بكل طلب. ما في هيدر ولا باراميتر بيغيّر المتجر. `/api/context` POST بيفحص الوصول قبل ما يوقّع. |
| فحص الأصل | `proxy.ts › validateApiOrigin` | لكل POST/PUT/PATCH/DELETE على `/api/*`: الـOrigin لازم يطابق الـHost أو `ALLOWED_ORIGINS`. طلب بلا Origin بيمرّ (عميل غير متصفح). |
| «عاين كـ» | `lib/preview-mode.ts` · `proxy.ts` | للمالك بس. البروكسي بيرفض أي كتابة أثناء المعاينة إلا `/api/preview` و`/api/auth/logout`، والقراءات بتنختم بهيدر HMAC. |
| تطبيق الأندرويد | `lib/app-bearer.ts` | هيدر `x-zaki-client: android` + Bearer ← البروكسي بيحوّلو لكوكي الجلسة وبيرمي أي كوكي إجا مع الطلب. |
| مفاتيح الأنظمة | `lib/v1/system-token.ts` | `/api/v1/*` بتوكن نظام بنطاق (scope)، مش جلسة. |
| مساعد الاتصال | `lib/call-helper/door.ts` | توكن جهاز (SHA-256 محفوظ)، بيتأكد إن صاحبو ACTIVE وبنفس الشركة. |

---

# أ. الشاشات

> الرموز: `←` = بيبعت. المفتاح بين قوسين هو يلّي بيسألو الباب فعلاً (من ملف الـroute). «—» = الباب ما بيسأل مفتاح (جلسة بس).

## /login — تسجيل الدخول
- الملف: `app/(system)/login/page.tsx` (+ `layout.tsx`) · المكوّنات: `components/shell/SecondFactor.tsx`
- المفتاح: عام (`PUBLIC_PATHS` بـ`proxy.ts:51`).
- بطاقة الدخول:
  - إشعارات فوق: `?suspended=1` ← «تم إيقاف حسابك. يرجى التواصل مع المدير.» · `?idle=1` ← «أُغلقت الجلسة تلقائياً لعدم الاستخدام…» · `?replaced=1` ← نص `SESSION_REPLACED_AR`.
  - حقول: «البريد الإلكتروني» · «كلمة المرور» · مربّع «تذكرني».
  - زر «تسجيل الدخول» ← `POST /api/auth/login` `{email, password, remember}` (عام؛ حدود: 8/5د لكل عنوان+بريد، 20/5د لكل عنوان ×5 إذا العنوان مجهول، 30 غلط/5د لكل بريد).
  - زر البصمة (مفتاح مرور) ← `POST /api/auth/passkey/login` (مرتين: طلب التحدّي ثم التوقيع).
  - الحساب PENDING ← بيدخل بجلسة وبيروح على `/pending`؛ رابط «عرض حالة الحساب».
  - رابط «نسيت كلمة المرور» بيطلع بس إذا `showForgotLink()` (`lib/forgot-link.ts`): مخفي بالإنتاج إلا مع `NEXT_PUBLIC_SHOW_RESET_LINK=true`.
- الخطوة الثانية (بس إذا `AUTH_TWO_FACTOR_REQUIRED=on` — مطفي افتراضياً بقرار المالك 11/11):
  - تحقّق: حقل الرمز ← `POST /api/auth/2fa/verify` · أو بصمة ← `POST /api/auth/passkey/assert` · زر «رجوع».
  - تفعيل أول مرة: `POST /api/auth/2fa/start` (QR + «لا تستطيع المسح؟ أدخل المفتاح يدويّاً») ثم `POST /api/auth/2fa/enrol` ← رموز الاسترداد ← زر «حفظتُها — إلى تسجيل الدخول».
- موبايل: نفس البطاقة، لا فرق بالكود.

## /register — إنشاء حساب
- الملف: `app/(system)/register/page.tsx` · عام.
- حقول: «الاسم الكامل *» · «البريد الإلكتروني *» · «كلمة المرور *» · «تأكيد كلمة المرور *».
- زر «إنشاء الحساب» ← `POST /api/auth/register` (عام). الباب مسكّر (إلا إذا `AUTH_SELF_SIGNUP=on`، أو أول مالك: `INITIAL_SUPER_ADMIN_EMAIL` وما في أي SUPER_ADMIN). الحساب الجديد `PENDING_USER`/`PENDING` بلا شركة وبلا جلسة.

## /forgot-password — استعادة كلمة المرور
- الملف: `app/(system)/forgot-password/page.tsx` · عام.
- حقل «البريد الإلكتروني المسجل» · زر «إرسال رابط إعادة التعيين» ← `POST /api/auth/forgot-password` (عام، 5/15د لكل عنوان). الجواب واحد للبريد الموجود وغير الموجود. **ما في شي بيبعت إيميل بالإنتاج** (الرابط مخفي من `/login` لهالسبب)؛ `devToken` بيرجع بس خارج الإنتاج.

## /reset-password — تعيين كلمة مرور جديدة
- الملف: `app/(system)/reset-password/page.tsx` · عام.
- حقول: «كلمة المرور الجديدة *» · «تأكيد كلمة المرور *» · زر «تعيين كلمة المرور الجديدة» ← `POST /api/auth/reset-password` `{token, password}`. التوكن 32 بايت عشوائي، محفوظ SHA-256، ساعة وحدة، لمرة وحدة. بيرفع `tokenVersion` وبيمسح مفاتيح المرور وما بيعطي جلسة.

## /pending — الحساب بانتظار الموافقة
- الملف: `app/(system)/pending/page.tsx` ← `components/shell/AccountScreens.tsx › PendingScreen`.
- عنوان «الحساب بانتظار موافقة المدير» + البريد · زر خروج ← `POST /api/auth/logout`.
- الحارس: `proxy.ts` بيحبس حالة PENDING على `/pending` و`/admin/profile` بس. كل الأبواب بترفض غير ACTIVE (`requireAuth`)؛ يلّي بيوصلو الحساب المعلّق: `GET /api/auth/me` · `POST /api/auth/logout` · `GET /api/auth/passkey` (مفاتيحو هو، وفاضية).

## /entry — اختر البلد والمتجر
- الملف: `app/(system)/entry/page.tsx` (`requireActiveUser`) ← `components/shell/EntryPicker.tsx`.
- «اختر البلد» ← `GET /api/context` · اختيار ← `POST /api/context` `{countryId, storeId}` (جلسة؛ `validateSelection` بيرفض بلد/متجر مش من وصولو) · «اختر المتجر» · زر «تغيير البلد».
- لحامل `geo.manage`: نموذج «اسم البلد»/«الرمز (ISO)» ← `POST /api/geo/countries` (`geo.manage`) · نموذج «اسم المتجر»/«المعرّف (بالإنجليزية)» ← `POST /api/geo/stores` (`geo.manage`).

## /no-access — لا توجد شاشة متاحة
- الملف: `app/(system)/no-access/page.tsx` (`requireActiveUser` ثم `landingRouteFor`؛ إذا إلو شاشة بيتحوّل عليها) ← `AccountScreens.tsx › NoAccessScreen`.
- عنوان «لا توجد شاشة متاحة لحسابك» · زر خروج ← `POST /api/auth/logout`.

## /admin/profile — الملف الشخصي
- الملف: `app/(system)/(shell)/admin/profile/page.tsx` ← `components/screens/ProfileScreen.tsx` + `components/settings/PasskeySection.tsx`
- المفتاح: ولا مفتاح (أي موظف؛ `r('/admin/profile', …, null)` بالسجل).
- بطاقة «معلومات الحساب» (قراءة فقط: الدور، الحالة…).
- بطاقة «البيانات الشخصية»: «الاسم الكامل» · «رابط صورة الملف (اختياري)» (أي رابط `url` ≤500 حرف — بينعرض `<img src>` بهالشاشة بس).
- بطاقة «تغيير كلمة المرور»: «كلمة المرور الحالية» · «كلمة المرور الجديدة» · «تأكيد كلمة المرور الجديدة».
- زر «حفظ التغييرات» ← `PATCH /api/profile` (— ؛ `requireAuth`). تغيير الكلمة بدّو الحالية، وبيرفع `tokenVersion` (بيطلّع كل الأجهزة) وبيمسح مفاتيح المرور.
- بطاقة البصمة (`PasskeySection`): القائمة ← `GET /api/auth/passkey` · «سجّل بصمةَ هذا الجهاز» ← حقل «كلمة المرور الحالية» + «أكّد وسجّل البصمة» ← `POST /api/auth/passkey` ثم `POST /api/auth/passkey/register` · «احذف المفتاح» (بعد سؤال) ← `DELETE /api/auth/passkey?id=`.
- اختيار المظهر ← `PATCH /api/profile/theme`.

## /admin/users — الموظفين
- الملف: `app/(system)/(shell)/admin/users/page.tsx` ← `components/screens/UsersScreen.tsx` · `users/CreateUserModal.tsx` · `shell/PreviewAs.tsx`
- مفتاح الصفحة: `users.view`.
- الرأس: زر «موظف جديد» (بيطلع لحامل `users.create`) · زر «تحديث القائمة».
- فلاتر: «بحث بالاسم أو البريد الإلكتروني...» · «كل الأدوار» · «كل الحالات».
- القائمة ← `GET /api/users?…` (`users.view`، شركة كاملة) · الدرجات ← `GET /api/users/grades?ids=` (`users.view` + `team.monitor`) · زر «إدارة» لكل صف · رابط «الدور والصلاحيات والوصول» ← `/admin/users/[id]`.
- نافذة «إدارة حساب: …» ← `GET /api/users/[id]/profile` (`users.view`):
  - «حالة الحساب»: «اعتماد الحساب»/«تنشيط الحساب» ← `PATCH /api/users/[id]` `{action:'changeStatus', status:'ACTIVE'}` (`users.edit`) · «إيقاف مؤقت» (تأكيد «إيقاف المستخدم؟») ← `{status:'SUSPENDED'}` · «تعطيل» (تأكيد «تعطيل المستخدم؟») ← `{status:'DISABLED'}` · «إنهاء كل الجلسات» ← `{action:'forceLogout'}` (`users.edit`). الحذف `{action:'delete'}` بدّو `users.delete`. الباب بيفحص `mayActOnUser` + `canActOnUser` وبيرفض تغيير حالة النفس.
- نافذة «موظف جديد» (`CreateUserModal`): الأدوار ← `GET /api/roles` (**`roles.view`** — مش مفتاح الصفحة، شوف A-128؛ بلا هالمفتاح القائمة فاضية وتحت بيضلّ «ناقص: الدور») · البلدان ← `GET /api/geo/countries` (`geo.view`) · حقول «الاسم» · «البريد الإلكتروني» · «كلمة المرور» · «الهاتف (اختياري)» · «الدور» · البلدان/المتاجر · «إلغاء» · «إنشاء الحساب» ← `POST /api/users` (`users.create`؛ `canConferRole`؛ الوصول الجغرافي بدّو `geo.manage`).
- بطاقة «عاين كـ» (للمالك بس): «مين بدك تعاين؟» ← `GET /api/preview` · «عاين» ← `POST /api/preview` · «رجوع لحسابي» ← `DELETE /api/preview`.
- موبايل: القائمة عبر `<Rows>` المشترك؛ ما في كود خاص بالموبايل بهالشاشة.

## /admin/users/[id] — ملف الموظف
- الملف: `app/(system)/(shell)/admin/users/[id]/page.tsx` ← `components/screens/UserDetailScreen.tsx` + `users/{UserNameField,UserShift,UserSalary,UserCommissionCurrency,UserAccessSections}.tsx`
- مفتاح الصفحة: `users.view` (نفس مفتاح القائمة). التحميل ← `GET /api/users/[id]/profile` (`users.view`؛ الراتب لحامل `payroll.view`).
- رأس الهوية: الرتبة · آخر دخول · تاريخ التسجيل · الاسم (`UserNameField`) ← `PATCH /api/users/[id]` (`users.edit`).
- بطاقة «كلمة السرّ»: حقل «اكتبها، أو ولّد واحدة» · «ولّد واحدة» · «غيّر كلمة السرّ» ← `PATCH /api/users/[id]` `{action:'resetPassword', …}` (`users.edit` + `users.security`) ← الكلمة المؤقتة بتنعرض مرة وحدة مع «انسخ».
- بطاقة «التحقّق بخطوتين»: «أصدر رمز تفعيل» ← `POST /api/users/[id]/enrol-code` (`users.security` عبر `mayIssueEnrolCode`) · «أعِد ضبط التحقّق بخطوتين» ← `DELETE /api/users/[id]/two-factor` (`users.security`، مش لنفسو).
- بطاقة «الدور والصلاحيات»: «تغيير الدور» (القائمة ← `GET /api/roles`، `roles.view`) · «حفظ الدور» ← `PATCH /api/users/[id]` `{action:'assignRole', roleId|role}` (`users.edit` + `canConferRole`).
- قسم الوصول الجغرافي (`UserGeoAccessSection`، لحامل `geo.manage`): ← `GET /api/geo/countries` · «احفظ الوصول» ← `PUT /api/users/[id]/geo-access` (`geo.manage`).
- الهاتف («هاتف الموظف») ← `PATCH /api/users/[id]` `{action:'updateContact'}` (`users.edit`).
- الدوام (`UserShift`) ← `PATCH /api/users/[id]` (`users.shift`؛ دوام النفس بدّو `payroll.pay`).
- الراتب (`UserSalary`) ← `PATCH /api/users/[id]` (`payroll.pay`) · القسيمة ← `GET /api/payroll/payslip?userId=` · نافذة «صرف الراتب» ← `POST /api/payroll/payslip`.
- عملة العمولة (`UserCommissionCurrency`) ← `PATCH /api/users/[id]` (`payroll.pay`).
- بطاقة «الصلاحيات الفعّالة» ← `GET /api/users/[id]/permissions` (`users.view`) · بحث «بحث في الصلاحيات…».
- بطاقة «استثناءات المستخدم» (لحامل `roles.edit`): «إضافة استثناء» ← نافذة («تخصيص نطاق الوصول» · «النطاق» · منتقي التصنيفات ← `GET /api/categories` · منتقي المنتجات ← `GET /api/products?q=`) ← «حفظ» ← `PUT /api/users/[id]/permissions` `{overrides, version}` (`roles.edit`) · «إزالة» ← `DELETE /api/users/[id]/permissions/[permission]` (`roles.edit`).
- بطاقة «حجم العمل الحالي» (طلبات مسندة/مستلمة/منشأة).
- موبايل: ما في كود خاص.

## /admin/permissions — الصلاحيات (الأدوار)
- الملف: `app/(system)/(shell)/admin/permissions/page.tsx` ← `components/screens/PermissionsScreen.tsx`
- مفتاح الصفحة: `roles.view`. القائمة ← `GET /api/roles` (`roles.view`) · «بحث عن دور…».
- نافذة «دور جديد» / «تعديل الدور: …»: «اسم الدور» · «بحث في الصلاحيات…» · مربعات الصلاحيات + نطاق كل وحدة (تصنيفات ← `GET /api/categories`، منتجات ← `GET /api/products?q=`) · «إلغاء» · حفظ ← `POST /api/roles` (`roles.create`) أو `PATCH /api/roles/[id]` (`roles.edit`؛ دور النظام بدّو `roles.edit_system`) · «الافتراضي» ← `GET /api/roles/[id]/default`.
- نافذة «نسخ الدور»: «اسم الدور الجديد» · «نسخ» ← `POST /api/roles/[id]/duplicate` (`roles.create`).
- نافذة «حذف الدور»: اختيار دور بديل · «حذف نهائي» ← `DELETE /api/roles/[id]?replacementRoleId=` (`roles.delete`).
- مظهر الدور ← `PUT /api/roles/[id]/theme` (`roles.edit`).
- موبايل: الكود التقني للمفتاح مخفي تحت `sm` (سطر 700)؛ غير هيك لا فرق.

## /control/audit — سجل التدقيق
- الملف: `app/(system)/(shell)/control/audit/page.tsx` ← `components/screens/AuditScreen.tsx` · `TeamLeaderAudit.tsx`
- مفتاح الصفحة: `audit.view`.
- فلاتر: المدة (`DateRange`) · «بحث بالإجراء (حذف، تأكيد…) أو نوع السجلّ أو معرّفه…» · المستخدم · نوع السجل ← `GET /api/audit-logs` (`audit.view`؛ **الشركة كاملة** — جدول `audit_logs` ما فيه عمود متجر؛ مبالغ الرواتب بتنقص لمين ما معو `payroll.view`، وأرقام الشركاء لمين ما معو `finance.partners`).
- بطاقة «تدقيق قائد الفريق» (للمالك بس) ← `GET /api/audit/team-leader?day=&leaderId=` (وصول كامل).
- موبايل: `<Rows>`؛ لا كود خاص.

## /control/app-errors — أعطال التطبيق
- الملف: `app/(system)/(shell)/control/app-errors/page.tsx` ← `components/screens/AppErrorsScreen.tsx`
- مفتاح الصفحة: `audit.view`. فلتر «النوع» ← `GET /api/client-errors?kind=&version=` (`audit.view`، شركة).
- الكتابة مش من هالشاشة: `POST /api/client-errors` من تطبيق الأندرويد (أي موظف نشط، 120/10د). النص بينعرض كنص React (ما في `dangerouslySetInnerHTML`).

## /control/blacklist — القائمة السوداء
- الملف: `app/(system)/(shell)/control/blacklist/page.tsx` ← `components/screens/BlacklistScreen.tsx`
- مفتاح الصفحة: `control.blacklist`. بحث «رقم الهاتف، الاسم أو السبب» · «أظهر المفكوكين» ← `GET /api/control/blacklist` (`control.blacklist`؛ شركة كاملة — `customer_blocks` بلا عمود متجر).
- نافذة «حظر رقم»: الرقم · الاسم · السبب («مثال: رفض الاستلام 3 مرات متتالية») ← `POST /api/control/blacklist` (`control.blacklist_manage`).
- نافذة «فك الحظر — <الرقم>»: السبب ← «فك الحظر» ← `PATCH /api/control/blacklist` (`control.blacklist_manage`). ما في حذف.

---

# ب. مفتاح الشاشة ≠ مفتاح بابها (السؤال ٨)

الطريقة: مفاتيح كل صفحة من `lib/route-registry.ts`، والأبواب يلّي مكوّناتها بتناديها من `map.json`، ومفتاح كل `GET` من ملف الـroute. السطر بيطلع إذا الباب بيسأل مفتاحاً حرفياً ومش واحد من مفاتيح الصفحة. **أغلب السطور بطاقات فرعية داخل الشاشة** (المكوّن مستورد بأكتر من شاشة، والبطاقة بتختفي أو بترجع 403 لحالها) — مش ثغرة. يلّي انقرا باليد وإلو أثر:

| الشاشة | مفتاحها | الباب | مفتاح الباب | الحكم |
|---|---|---|---|---|
| /admin/users («موظف جديد») و/admin/users/[id] («تغيير الدور») | `users.view` (+`users.create`/`users.edit` للزر) | `GET /roles` | `roles.view` | **A-128** — القائمة بتفضى وما بتقول السبب |
| /growth/landing-chats | `whatsapp.view` | `GET /landing-chats*` | `whatsapp.view` | المفتاح مطابق؛ النقص بالمتجر ← **A-124** |
| /finance/wallets | `finance.cashbox_view` | `PATCH/DELETE /finance/wallets/[id]` | `finance.wallets_manage` | المفتاح أقوى من الشاشة (صح)؛ النقص بالمتجر ← **A-125** |
| /settings/commission | `commission.view` | `GET /finance/commission` · `GET /finance/commission/payout` | `finance.view` | انحسم — مش ثغرة: الشاشة بتلقط الـ403 (`CommissionSettingsScreen.tsx:130-136`) وبطاقة «عمولات الشهر الحالي» بترسم «—» (`:330-331`)؛ دفتر المال بمفتاح المال |
| /settings/links | `whatsapp.manage` · `telegram.connect` | `GET /telegram/status` · `GET /telegram/sources` · `GET /whatsapp/connection` | `telegram.view` · `whatsapp.view` | انحسم — مش ثغرة: الكتالوج بيربطهم (`permission-catalog.ts:594,612-613`) وأبواب الأدوار بترفض الزوج اليتيم الجديد (`ORPHAN_ACTION`، `roles/the-role-doors-keep-an-action-with-its-screen.test.ts`) |
| /settings/couriers («أجور التوصيل») · /ops/batches · /ops/shipments/new · /ops/tracking · /finance/collection | مفاتيح الشحن والتحصيل | `PUT /settings/delivery-fees` · `POST /shipping-batches` · `PATCH /shipping-batches/[id]` · `POST /ops/shipments` · `POST /orders/[id]/shipping` · `POST /orders/[id]/delivery-attempts` · `POST /ops/tracking/transfer` · `POST /finance/statements` | مفتاح كل باب مطابق | المفتاح مطابق؛ النقص بالمتجر: id شركة الشحن بينفحص بالشركة بس ← **A-126** |
| /dashboard · /finance/profit (جدول شركات الشحن) | `reports.view`… | `GET /orders/shipping/performance` | `reports.view` · `finance.view` · `orders.change_status` | القائمة لكل شركات شحن الشركة (`route.ts:46-49`) والعدّ للمتجر — مصدر الـid لـ**A-126** |
| /admin/jobs | `settings.view` | `POST /admin/jobs` | `settings.jobs` | الكتابة بمفتاح أقوى (صح) |
| /control/audit | `audit.view` | `GET /audit/team-leader` | مالك | بطاقة للمالك بس (صح) |

كل السطور يلّي طلّعها السكريبت (119):

| الشاشة | مفاتيح الشاشة | الباب | مفتاح الباب (حرفي؛ `+can` = بديل أو تفصيل داخل الباب) |
|---|---|---|---|
| /abandoned-carts | orders.view | GET /confirmation/leads | confirmation.supervise (+can: confirmation.pull) |
| /abandoned-carts | orders.view | GET /orders/form-options | orders.create (+can: orders.assign) |
| /admin/permissions | roles.view | GET /users | users.view |
| /admin/permissions | roles.view | GET /moderators | users.view (+can: commission.view) |
| /admin/users | users.view | GET /roles | roles.view |
| /admin/users | users.view | GET /geo/countries | geo.view |
| /admin/users | users.view | GET /performance/team | team.monitor |
| /apps/installed | apps.view | GET /settings/system-tokens | apps.tokens |
| /confirmation/distribution | confirmation.supervise | GET /confirmation/distribution/manual | confirmation.reassign · team.monitor |
| /confirmation/distribution | confirmation.supervise | GET /confirmation/winback/prices | confirmation.winback (+can: offers.rules) |
| /confirmation/distribution | confirmation.supervise | GET /confirmation/winback/bulk | confirmation.winback (+can: orders.assign) |
| /confirmation/distribution | confirmation.supervise | GET /confirmation/winback/offers | settings.view (+can: settings.manage) |
| /confirmation/follow-up | confirmation.supervise | GET /confirmation/winback/prices | confirmation.winback (+can: offers.rules) |
| /confirmation/follow-up | confirmation.supervise | GET /confirmation/winback/bulk | confirmation.winback (+can: orders.assign) |
| /confirmation/follow-up | confirmation.supervise | GET /confirmation/winback/offers | settings.view (+can: settings.manage) |
| /confirmation/mine | confirmation.work · confirmation.pull | GET /settings/messages | settings.messages |
| /confirmation/mine | confirmation.work · confirmation.pull | GET /confirmation/queue/orders | confirmation.supervise |
| /confirmation/mine | confirmation.work · confirmation.pull | GET /orders/form-options | orders.create (+can: orders.assign) |
| /confirmation/mine | confirmation.work · confirmation.pull | GET /customers/[id]/duplicates-exempt | confirmation.rules_edit |
| /confirmation/mine | confirmation.work · confirmation.pull | GET /confirmation/distribution/mode | confirmation.rules_view · confirmation.supervise · team.monitor (+can: confirmation.rules_view) |
| /confirmation/rules | confirmation.rules_view | GET /confirmation/rules/check | users.view (+can: confirmation.pull) |
| /confirmation/rules | confirmation.rules_view | GET /settings/wrong-number-sources | settings.view (+can: settings.manage) |
| /confirmation/rules | confirmation.rules_view | GET /settings/store-confirm | settings.view (+can: settings.manage) |
| /confirmation/rules | confirmation.rules_view | GET /confirmation/winback/offers | settings.view (+can: settings.manage) |
| /confirmation/rules | confirmation.rules_view | GET /confirmation/rules/fired | team.monitor |
| /confirmation/rules | confirmation.rules_view | GET /confirmation/rules/people | users.view |
| /confirmation/rules | confirmation.rules_view | GET /confirmation/job-roles | users.view (+can: confirmation.rules_edit) |
| /confirmation/winback-list | confirmation.work | GET /settings/messages | settings.messages |
| /control/audit | audit.view | GET /settings/no-answer-returns | settings.view |
| /control/audit | audit.view | GET /settings/per-line-settlement | settings.view |
| /control/audit | audit.view | GET /finance/partners | finance.partners |
| /control/audit | audit.view | GET /finance/partners/withdrawals | finance.partners |
| /control/audit | audit.view | GET /finance/exchange-rates | finance.partners |
| /control/audit | audit.view | GET /inventory/counts/[id] | inventory.view |
| /customers | customers.view · customers.view_basic | GET /confirmation/mine | confirmation.work (+can: whatsapp.send) |
| /customers | customers.view · customers.view_basic | GET /settings/messages | settings.messages |
| /customers | customers.view · customers.view_basic | GET /growth/intelligence/ask | ai.use (+can: settings.view) |
| /dashboard | dashboard.view | GET /analytics | reports.view |
| /dashboard | dashboard.view | GET /orders/form-options | orders.create (+can: orders.assign) |
| /dashboard | dashboard.view | GET /analytics/daily | reports.view |
| /finance/matching | settlement.review | GET /finance/statements | settlement.view |
| /finance/matching | settlement.review | GET /finance/statements/[id] | settlement.view |
| /finance/matching | settlement.review | GET /finance/statements/search | settlement.view (+can: customers.view) |
| /finance/matching | settlement.review | GET /ops/tracking | ops.track (+can: settlement.view · finance.cashbox · ops.returns_view · settlement.review · ops.close_legacy · ops.deliver · ops.transfer · ops.write_off · ops.undo_delivery) |
| /finance/matching | settlement.review | GET /finance/statements/manual | settlement.upload |
| /finance/matching | settlement.review | GET /finance/wallets | settlement.upload (+can: finance.cashbox_view) |
| /finance/profit | finance.view | GET /finance/wallets | settlement.upload (+can: finance.cashbox_view) |
| /finance/profit | finance.view | GET /finance/partners/statement | finance.partners |
| /finance/profit | finance.view | GET /finance/wallets/[id]/movements | finance.cashbox_view |
| /finance/profit | finance.view | GET /finance/partners/draws/backfill | finance.partners |
| /finance/profit | finance.view | GET /finance/history/movements | finance.cashbox_view |
| /finance/profit | finance.view | GET /finance/history/transfers | finance.cashbox_view |
| /finance/profit | finance.view | GET /finance/history/withdrawals | finance.partners |
| /finance/rules | settings.view | GET /finance/partners | finance.partners |
| /finance/rules | settings.view | GET /finance/exchange-rates | finance.partners |
| /finance/transfers | finance.cashbox_view | GET /finance/wallets | settlement.upload (+can: finance.cashbox_view) |
| /finance/transfers | finance.cashbox_view | GET /finance/history/withdrawals | finance.partners |
| /finance/wallets | finance.cashbox_view | GET /finance/wallets | settlement.upload (+can: finance.cashbox_view) |
| /finance/wallets | finance.cashbox_view | GET /finance/partners/statement | finance.partners |
| /finance/wallets | finance.cashbox_view | GET /finance/partners/withdrawals | finance.partners |
| /finance/wallets | finance.cashbox_view | GET /finance/exchange-rates | finance.partners |
| /finance/wallets | finance.cashbox_view | GET /finance | finance.view |
| /finance/wallets | finance.cashbox_view | GET /geo/countries | geo.view |
| /finance/wallets | finance.cashbox_view | GET /finance/history/withdrawals | finance.partners |
| /growth/campaigns | campaigns.view | GET /landing-pages | landing_pages.view |
| /growth/campaigns | campaigns.view | GET /settings/ad-accounts/[id] | settings.view |
| /growth/intelligence | growth.intelligence | GET /growth/intelligence/ask | ai.use (+can: settings.view) |
| /growth/performance | reports.view | GET /performance/team | team.monitor |
| /growth/performance | reports.view | GET /confirmation/eod-report | team.monitor |
| /growth/performance | reports.view | GET /growth/intelligence | growth.intelligence |
| /growth/performance | reports.view | GET /confirmation/mine | confirmation.work (+can: whatsapp.send) |
| /growth/performance | reports.view | GET /confirmation/postponed | confirmation.work · confirmation.supervise (+can: confirmation.supervise · confirmation.reassign) |
| /growth/performance | reports.view | GET /performance/scorecard | team.monitor |
| /growth/whatsapp/inbox | whatsapp.view | GET /whatsapp/users | whatsapp.assign |
| /inventory/balances | inventory.view | GET /inventory/old-stock | inventory.adjust |
| /inventory/balances | inventory.view | GET /production | production.view |
| /inventory/counts | inventory.view | GET /inventory/counts/statement | inventory.count_approve |
| /inventory/transfers | inventory.view | GET /inventory/pairs | inventory.transfer |
| /manufacturing | production.view | GET /inventory | inventory.view |
| /ops/batches | ops.batches | GET /ops/shipments/[id]/dispatch | ops.ship |
| /ops/batches | ops.batches | GET /ops/labels | ops.labels (+can: customers.view) |
| /ops/preparation | ops.prepare | GET /ops/labels | ops.labels (+can: customers.view) |
| /ops/preparation | ops.prepare | GET /confirmation/mine | confirmation.work (+can: whatsapp.send) |
| /ops/preparation | ops.prepare | GET /settings/messages | settings.messages |
| /ops/preparation | ops.prepare | GET /customers/[id]/duplicates-exempt | confirmation.rules_edit |
| /ops/shipments/new | ops.ship | GET /ops/labels | ops.labels (+can: customers.view) |
| /ops/tracking | ops.track | GET /confirmation/mine | confirmation.work (+can: whatsapp.send) |
| /ops/tracking | ops.track | GET /settings/messages | settings.messages |
| /ops/tracking | ops.track | GET /finance/statements/manual | settlement.upload |
| /ops/tracking | ops.track | GET /finance/wallets | settlement.upload (+can: finance.cashbox_view) |
| /ops/tracking | ops.track | GET /finance/statements/[id] | settlement.view |
| /orders | orders.view | GET /moderators | users.view (+can: commission.view) |
| /orders | orders.view | GET /reports/export | reports.export |
| /orders | orders.view | GET /ops/labels | ops.labels (+can: customers.view) |
| /orders | orders.view | GET /confirmation/mine | confirmation.work (+can: whatsapp.send) |
| /orders | orders.view | GET /settings/messages | settings.messages |
| /orders | orders.view | GET /orders/form-options | orders.create (+can: orders.assign) |
| /orders | orders.view | GET /orders/import | orders.create |
| /orders | orders.view | GET /customers/[id]/duplicates-exempt | confirmation.rules_edit |
| /settings/ai | settings.view | GET /settings/messages | settings.messages |
| /settings/commission | commission.view | GET /finance/commission | finance.view |
| /settings/commission | commission.view | GET /users | users.view |
| /settings/commission | commission.view | GET /finance/commission/payout | finance.view |
| /settings/commission | commission.view | GET /finance/commission/progress | settings.view (+can: commission.view) |
| /settings/commission | commission.view | GET /settings/agent-commission | settings.view |
| /settings/couriers | settings.view | GET /confirmation/mine | confirmation.work (+can: whatsapp.send) |
| /settings/couriers | settings.view | GET /settings/messages | settings.messages |
| /settings/geo | geo.view | GET /geo/stores/usage | geo.manage |
| /settings/geo | geo.view | GET /geo/warehouses/[id]/keepers | geo.manage |
| /settings/geo | geo.view | GET /whatsapp/connection | whatsapp.view |
| /settings/links | whatsapp.manage · telegram.connect | GET /whatsapp/connection | whatsapp.view |
| /settings/links | whatsapp.manage · telegram.connect | GET /telegram/status | telegram.view |
| /settings/links | whatsapp.manage · telegram.connect | GET /telegram/sources | telegram.view |
| /settings/links | whatsapp.manage · telegram.connect | GET /whatsapp/bot | whatsapp.view (+can: whatsapp.manage) |
| /settings/tracking | settings.view | GET /settings/ad-accounts/oauth/[platform]/start | settings.manage |
| /store/landing-pages | landing_pages.view | GET /store/design | storefront.view |
| /store | storefront.view · storefront.manage · geo.manage | GET /landing-pages/[id]/after-order | landing_pages.view · offers.view (+can: offers.manage) |
| /store | storefront.view · storefront.manage · geo.manage | GET /landing-pages/[id]/recommendations | landing_pages.view |
| /store | storefront.view · storefront.manage · geo.manage | GET /offers | offers.view |

---
