# The press pass at 1280 px — summary

Every button of every screen was pressed once by `press.mjs` (its text: [press.mjs](press.mjs.md)) on a throw-away copy of the LOCAL database with invented data. A dialog that opened was read and closed; a menu was read; a navigation was followed and walked back. What each screen holds is in [00-map.md](../../00-map.md) §6.

**desk: screens 92 · buttons pressed 717 · shut 57 · dialogs 148 · menus 1 · navigations 74 · not reached by the click 163 · stuck 0**

- «shut» = the button was disabled when the pass reached it.
- «not reached by the click» = covered by a floating control, off-screen at this width, or re-drawn away; each is named per screen in the map.
- «PAGE ERRORS» = an uncaught error in the page; «5xx» = a server error answered to a press. Both are 0.
- «4xx» = a refusal answered to a press (most are the right refusal for an empty form or for the role that pressed).
- «WROTE AT ONCE» = a press that sent a write with no dialog first. Most are meant to (a save button, a theme tile); the ones that should ask first are findings (A-121 «إيقاف مؤقت», and the batch handover of A-048).

```text
desk: screens 92 · buttons pressed 717 · shut 57 · dialogs 148 · menus 1 · navigations 74 · not reached by the click 163 · stuck 0

PAGE ERRORS 0

5xx 0

4xx 14
  /confirmation/queue «إلى الطابور» → POST /api/confirmation/postponed 409
  /ops/preparation «اطبع البوليصة» → POST /api/ops/labels 409
  /apps/store «تثبيت» → POST /api/apps/installs 403
  /products/24c1d517-f629-4c68-b81b-0a33a29d2277 «حفظ المقاسات والألوان» → PUT /api/products/:id/variants 400
  /orders «اطبع بوليصة SY1-2026-0056» → POST /api/ops/labels 409
  /confirmation/distribution «إلى الطابور» → POST /api/confirmation/postponed 409
  /growth/performance «سكور الموظفين» → GET /api/performance/commission-preview 403
  /growth/performance «مشرف التأكيد» → GET /api/orders/confirmation/team/:id?startDate=2026-12-10&endDate=2026-12-10 404
  /growth/performance «حساب بلا بلد» → GET /api/orders/confirmation/team/:id?startDate=2026-12-10&endDate=2026-12-10 404
  /growth/performance «إرسال التقرير (مرة وحدة)» → POST /api/confirmation/eod-report 400
  /settings/links «اختبار الاتصال» → POST /api/whatsapp/connection/test 400
  /settings/links «إعادة الاتصال» → POST /api/whatsapp/connection/reconnect 400
  /settings/ai «احفظ الإعدادات والنصوص» → GET /api/settings/ai/system 403
  /products/eaa91200-3e85-467a-b6b4-c8efb9af62da «حفظ المقاسات والألوان» → PUT /api/products/:id/variants 400

WROTE AT ONCE (no dialog first) 48
  /ops/preparation «رتّب لي الجولة» → POST /api/ai/picking 200
  /products/24c1d517-f629-4c68-b81b-0a33a29d2277 «لأسفل» → PATCH /api/offers 200
  /assistant «أعد توليد الملخّص» → POST /api/ai/daily-summary 200
  /assistant «كيف كان أداء المتجر اليوم؟» → POST /api/ai/chat 200
  /assistant «أي منتج هو الأكثر ربحاً؟» → POST /api/ai/chat 200
  /assistant «أي مودريتور أداؤه الأفضل؟» → POST /api/ai/chat 200
  /assistant «أي منتج نسبة رفضه الأعلى؟» → POST /api/ai/chat 200
  /assistant «هل أزيد إنتاج هذا المنتج؟» → POST /api/ai/chat 200
  /settings/geo «الهوية والواجهة» → POST /api/geo/stores/:id/waybill/preview 200
  /settings/geo «إيقاف مؤقت» → PATCH /api/geo/stores/:id 200
  /admin/jobs «شغّلها الآن» → POST /api/admin/jobs 200
  /admin/jobs «شغّلها الآن» → POST /api/admin/jobs 200
  /admin/users/47689865-3a0a-4572-b1cc-94e168a7c48d «أصدر رمز تفعيل» → POST /api/users/:id/enrol-code 200
  /confirmation/follow-up «إلى الطابور» → POST /api/confirmation/postponed 200
  /ops/batches «طباعة بوالص الدفعة» → POST /api/ops/labels 200
  /ops/batches «PDF» → POST /api/ops/labels 200
  /ops/batches «CSV» → POST /api/ops/labels 200
  /ops/batches «إغلاق الشحنة — سُلّمت للشركة» → PATCH /api/shipping-batches/:id 200
  /settings/couriers «أسنِدها لهذا المتجر» → PATCH /api/delivery-providers/:id 200
  /settings/links «احفظ» → PUT /api/settings/whatsapp-countries 200
  /settings/links «اختبر الاتصال» → POST /api/whatsapp/bot/test 200
  /settings/links «جرّب» → POST /api/settings/integrations/test 200
  /admin/staff-rules «احفظ العتبات» → PUT /api/settings/performance 200
  /abandoned-carts/4bf7a78e-1200-4130-bb58-4933529ffc39 «احفظ» → PATCH /api/abandoned-carts/:id 200
  /settings/ai «احفظ الإعدادات والنصوص» → PUT /api/settings/ai 200
  /admin/profile «غرفة العمليات ليل عميق وسماويّ برّاق — الافت» → PATCH /api/profile/theme 200
  /admin/profile «نهاري أبيض ونيليّ وبترولي — للمكاتب المضيئة » → PATCH /api/profile/theme 200
  /admin/profile «هادئ ورقيّ دافئ وتباين أقلّ — لمن يتعب من ال» → PATCH /api/profile/theme 200
  /admin/profile «سايبربنك نيونٌ على أسود — لليل، ولمن يشتغل و» → PATCH /api/profile/theme 200
  /admin/profile «إسلامي ملحمي كحليٌّ وذهب — زخرفةٌ على الباب،» → PATCH /api/profile/theme 200
  /admin/profile «إسلامي هادي ورقٌ عاجيٌّ وأخضرُ عميق — نهاريّ» → PATCH /api/profile/theme 200
  /admin/profile «كواكب ومجرّات سماءٌ بلا قمر — بنفسجيٌّ وسماو» → PATCH /api/profile/theme 200
  /admin/profile «مغامرة بحريّة ورقُ خريطةٍ وحبرٌ بحريّ — نهار» → PATCH /api/profile/theme 200
  /admin/profile «مدينة التسعينات نيونُ مدينةٍ ليلاً — قرنفليٌ» → PATCH /api/profile/theme 200
  /admin/profile «ساحل النيون ساحلٌ بعد الغروب — نيونٌ سماويٌّ» → PATCH /api/profile/theme 200
  /admin/profile «ليل سماويٌّ عميقٌ وذهبٌ دافئ، وصورٌ مرسومةٌ » → PATCH /api/profile/theme 200
  /admin/profile «ملحمة فحمٌ وذهبٌ قديم — داكنٌ وهادئ، للشاشات» → PATCH /api/profile/theme 200
  /admin/profile «فخامة نبيذيٌّ وذهبٌ ورديّ — نهاريٌّ فخم، وأق» → PATCH /api/profile/theme 200
  /admin/profile «نظيف صفحات فاتحة وبطاقات بيضاء وقائمة جانبية» → PATCH /api/profile/theme 200
  /admin/profile «تلقائي يتبع الجهاز — داكنٌ ليلاً، فاتحٌ نهار» → PATCH /api/profile/theme 200
  /admin/profile «احفظ» → PUT /api/nav/arrangement 200
  /products/eaa91200-3e85-467a-b6b4-c8efb9af62da «لأسفل» → PATCH /api/offers 200
  /confirmation/mine «اسحب الطلب التالي» → POST /api/confirmation/pull 201
  /confirmation/mine [اتصلي هلّق 0 اللي لا] «لا يرد 0/3» → POST /api/orders/:id/contact-attempts 200
  /confirmation/mine?tab=postponed «اسحب الطلب التالي» → POST /api/confirmation/pull 201
  /store/pages «صفحة جديدة» → POST /api/store/pages 201
  /store/menus «احفظ «قائمة الترويسة»» → PUT /api/store/menus?key=HEADER 200
  /store «متجر متجر الشركة الثانية (تجريبي) مغلق» → PATCH /api/geo/stores/:id 200

STUCK 0

SCREENS WITH ERROR
```
