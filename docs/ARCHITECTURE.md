# خريطة النظام — أين كل شي

نظام إدارة الطلبات (دفع عند الاستلام) على Next.js + Prisma + PostgreSQL.
هاد الملف خريطة، مش شرح. كل مسار فيه موجود فعلاً بالمستودع (تحقّقنا منه
٢٩/١٠)، ولا فيه أسرار. القواعد الثابتة وطريقة الشغل بـ`AGENTS.md`، والنشر
بـ`docs/ops/DEPLOY.md`.

## ١. الطبقات

| الطبقة | المكان | شو فيها |
|---|---|---|
| الصفحات | `src/app/(system)/(shell)/<قسم>/` | صفحات النظام الداخلي. كل صفحة رفيعة وبترسم شاشة |
| الشاشات | `src/components/screens/` | الشاشات الكبيرة (حوالي ١١٧ ملف). المكوّنات الصغيرة بمجلدات `src/components/<قسم>/` |
| المكوّنات المشتركة | `src/components/ui/` (زر، نافذة، مبلغ `Money`، صفحات `Pager`…) و`src/components/shell/` (الشريط والقائمة والبحث السريع) | |
| الأبواب (API) | `src/app/api/**/route.ts` | حوالي ٢٨٠ باب. كل باب بيسأل «مين أنت وشو بتقدر» قبل أي شي |
| المنطق | `src/lib/` | مجلد واحد مسطّح فيه الأغلب، ومجلدات فرعية للتكاملات (تحت) |
| الخطّافات | `src/hooks/` | `usePagedList` · `useLiveRefresh` · `useProducts`… |
| السياق | `src/context/AppContext.tsx` | الجلسة والمتجر والعملة للواجهة |
| قاعدة البيانات | `prisma/schema.prisma` + `prisma/migrations/` | الترحيلات تُكتب بالإيد وتضيف بس (نمط `20261027000000_sensitive_settings_own_key/`: `migration.sql` و`rollback.sql`) |
| الحارس العام | `src/proxy.ts` | يفصل العام (دخول، متجر، صفحات هبوط) عن الداخلي |

مفاتيح الشاشات كلها بسجل واحد: `src/lib/route-registry.ts` (القائمة والبحث
السريع والحارس بيقرؤوه). الصفحة اللي مش بالسجل = ٤٠٤ (`src/lib/page-guard.ts`).

## ٢. مجموعات `src/lib/` (بالاسم)

الملفات بدون تصنيف بمجلدات، فالمجموعة بتتعرّف من بداية الاسم:

| المجموعة | أمثلة |
|---|---|
| الطلب | `order-state.ts` (آلة الحالات) · `order-stages.ts` · `order-cancel.ts` · `order-closing.ts` · `order-seal.ts` · `order-parser.ts` · `order-tracking.ts` · `change-request-*.ts` (طلبات التعديل) · `edit-confirmed-window.ts` (نافذة الماسكة: تعديل/تأجيل/إلغاء المؤكَّد قبل الدفعة، مفتاح `orders.edit_confirmed`) · `confirmation-workflow.ts` · `confirmed-twin.ts` (حارس «توأم مؤكَّد» عند «تأكيد») · `twin-refusal.ts` · `shipping-workflow.ts` |
| مركز التأكيد v2 («لا يرد») | `call-proof*.ts` (إثبات الضغطة: قاعدة · حارس · كلام · مفتاح) · `no-answer-cadence.ts` (جدول المحاولات الخمس: قاعدة صرفة للموعد والعدّ والإغلاق والكلام؛ `cadenceCalOf(since, country)` هو البنّاء الوحيد لتقويم الخطة — المنطقة الزمنية + `weekendDays` + ساعات دوام البلد (بتتقرا من مكان واحد بـ`cadenceWorkWindow`، احتياط 10:00–22:00) — والباب وطلباتي بينادوه؛ #2/#3 جوّا الدوام، #4 عند `workHoursStart` البلد (10:00 احتياط)، #5 = 18:00 بيوم عمل؛ `cadenceVerdict` بتحسب حقيقة الوعد لحالها (`promiseArrived` بـ`work-first.ts`، نفسها اللي بتقراها الجولات والسحب) سواء الجولات شغّالة أو طافية، و`closedCardWords` بتقرر لبطاقة «أُغلقت اليوم» الجملة بدون رقم لما العدد تحت الحد؛ `GET /api/confirmation/mine` صف `closedToday` بيحمل `closedWords` الاختياري، تحت الجدول فقط) · `no-answer-cadence-switch.ts` (قارئ المفتاح، مغلق عند أي فشل) · `no-answer-rounds*.ts` و`no-answer-returns*.ts` (النظامان القديمان؛ `no-answer-returns.ts` فيه كمان دوال ترتيب الوعد والإعادات: `firstPromiseByDate` · `cadenceDueLineWhere` · `retryDueOf` · `firstRetryByDue`) · `confirmation-queue.ts` (السحب والتحرير؛ `pickPromiseArrived` (الخطوة 3 الموسّعة: وعد الزبون بأي حالة قابلة للسحب قبل الإعادات) و`pickMostOverdueRetry` بالخطوة 4أ (الإعادات بالموعد) — تحت الجدول بس، وعند امتلاء صفحة المسح `console.warn`؛ `orderReleasedByHerOwnPress` لباب واتساب الشركة بعد ضغطة «لا يرد» محسوبة — بيسأل `cadenceSince` بس (الجدول؛ وضع الإرجاع القديم ما بيدخل)) · `confirmation-workflow.ts` (`NO_ANSWER_CLOSE` هو المكان الواحد اللي بيقول أي رمز وأي ملاحظة بتكتبها كل قاعدة «لا يرد»: three = المفتاح مطفي/الجولات، five = الجدول؛ و`NO_ANSWER_CLOSE_REASONS/NOTES` قوائم قرّائو: بطاقة «أُغلقت اليوم» وباب التأكيد) · `winback.ts` (`WINBACK_RIDERS`/`winbackCodes`: الإغلاقان سبب استرجاع واحد؛ `winbackLabel`/`ruleSentence` بياخدوا `{ planOn }` — مطفي «ثلاث» بالحرف، شغّال بلا رقم؛ قائمة الاسترجاع بتبعت `cadenceOn: true` لما يكون المفتاح شغّال بس) · `order-timeline.ts` (`orderTimeline(db, id)`: كلمة `NO_ANSWER_RETURNED` بتتبع علامة القاعدة بـmetadata السطر `{"rule":"plan"}` اللي بيكتبها باب الجدول وقت الكتابة (`markPlanReturnLine`)؛ بلا علامة = «3 ساعات دوام») · `loss-analysis.ts` (`lossDisplayLines(..., { cadenceOn })`: صف «أُغلق بلا رد» المدمج بالعرض بس، حتى لرمز واحد مع المفتاح شغّال؛ والداتا رمزين). قاعدة: السحب بيقرا الموعد اللي كتبو الباب على سطر المحاولة (`nextFollowUpAt`)، وما بيحسبو من جديد. والفحص على PostgreSQL حقيقية قبل أي deploy: `scripts/verify-on-postgres/` — كيت فحص PostgreSQL حقيقية محلي (حاوية Docker مرمية `scratch_zaki` + سيناريو + `run-app` + `pull-order` + `screenshots`؛ وبالـCI كحارس دايم: `.github/workflows/verify-on-postgres.yml`)، ما بيلمس إنتاج، فحصو `src/lib/the-verification-kit-never-leaves-the-scratch-database.test.ts`. الخطوة C1 «فلتر الاستقبال»: `intake-filter.ts` (وسم الطلب المكرر والرقم المشكوك بعد الإنشاء، `orderActivity` بس؛ مهمة `intake-filter` كل دقيقتين + قبل السحب) · `intake-flags.ts` (الأسماء بلا imports) · `intake-filter-switch.ts` (مفتاحو الخاص `intakeFilter`)، تفاصيلها بـ`docs/confirmation-v2/step-c-changelog.md` · أولوية الطابور v2 (الخطوة D1، مفتاح `queuePriority`): `queue-priority.ts` (القواعد الصرفة: النسبة · الأوضاع · الطازج · التقادم) و`queue-priority-share.ts` (عدّ النسبة وآخر سحبات الموظفة) و`queue-priority-switch.ts` والفرع بـ`pickByPriority`/`priorityPlanFor` في `confirmation-queue.ts` · بطاقة أداء الموظفات وقياس «ما ردّ» (الخطوة G1): `agent-scorecard.ts` و`no-answer-measure.ts` (قراءة بس، قواعد صرفة + قارئ) وباب `GET /api/performance/scorecard` و`?part=measure` بباب «لا رد»، وقسمين بـ`AgentScorecard.tsx` (تحت اللوحة) و`NoAnswerWatch.tsx` · حاسبة عمولة الموظفات (تقدير، الخطوة G2): `agent-commission-calc.ts` (الحساب الصرف + قارئ التقدير) و`agent-commission-settings.ts` (الشرائح والبونص والبوابة بمفتاح `agentCommission`) وباب `GET /api/performance/commission-preview` (`payroll.view`) و`/api/settings/agent-commission` وبطاقتين: `CommissionPreview.tsx` و`AgentCommissionCard.tsx` · دور قائد الفريق (الخطوة H1): `TEAM_LEADER` بـ`src/types/auth.ts` وقالبو بقاعدة البيانات بترحيل `20261116120000_team_leader_role` (نسخة من قالب المشرف الحي ناقص `orders.change_price` و`campaigns.manage` وزائد `team.monitor`) · تقرير نهاية اليوم وتدقيق المالك (الخطوة H2): جدول `confirmation_eod_reports` وكود `eod-report.ts` (أرقام النظام والتحقق والانحراف والعيّنة) و`eod-metrics.ts` (ثوابت بلا استيراد)، وباب `GET/POST /api/confirmation/eod-report` (`team.monitor`) وباب المالك `GET /api/audit/team-leader` (`userHasFullAccess`)، وواجهتين: تبويب `EodReportForm.tsx` بتبويبات الأداء و`TeamLeaderAudit.tsx` تحت سجل التدقيق · الاسترجاع اليومي (الخطوة F1، مفتاح `winbackV2`): `winback-daily.ts` (النافذة 24–72 ساعة، قراءة قائمة الطلبات الملغاة والمؤجّلة الفايت موعدها، وطي أسطر التعيين والاتصال) و`winback-daily-words.ts` (ثوابت بلا استيراد) و`winback-v2-switch.ts`، وباب `GET/POST /api/confirmation/winback/daily`، وقسم `WinbackDaily.tsx` فوق «ملغاة سابقاً» وبطاقة `WinbackV2Card.tsx`، واعتماد «استرجاع» ببطاقة الأداء للي قدّم العرض · ليدز الصفحات (الخطوة E1، مفتاح `leadsV2`): باب `POST /api/webhooks/pages/leads` (عام، موقّع بـ`PAGES_WEBHOOK_SECRET` بشكل توقيع أحداث التطبيقات) و`src/lib/leads/` (`pages-signature.ts` و`lead-intake.ts` و`leads-v2-switch.ts`) وجدول `leads` وبطاقة `LeadsV2Card.tsx` — حفظ وتعليم 24 ساعة فقط، بدون طلب ولا شاشة (E2) · حدود اليد وصحة الطابور (الخطوة D2، نفس مفتاح `queuePriority`): `returnsLimits()` بـ`confirmation-queue.ts` (3 و20 بدل 5 و30) و`queue-health.ts`/`queue-health-words.ts` ولوحة `QueueHealthBoard.tsx` ومهمة `queue-health` (إشعارات) و`queue-modes-settings.ts` (ساعات الوضعين) و`queue-recalibration.ts` (ملاحظة الأسبوع) · شاشة الليدز وتحويلها (الخطوة E2، نفس مفتاح `leadsV2`): `src/lib/leads/lead-lane.ts` (`readLeadLane`/`convertLead` عبر `takeLandingOrder`/`dismissLead`) وباب `api/confirmation/leads` و`LeadsLane.tsx` فوق تبويبات «المتابعة» |
| محرر القواعد ومحرك القواعد (مركز التأكيد) | **المحرك:** `src/lib/confirmation-center/rules-engine/` — `registry.ts` (مصدر الحقيقة: كل سلة/حقل/معامل/قطعة/فعل/حدث وحالته `PLANNED`/`WIRED` بدليل) · `model.ts` · `resolve.ts` (المحلّل الواحد) · `sort.ts` · `desk.ts` · `conflicts.ts` · `segments.ts` · `guard.ts` (`applyChange`) · `storage.ts` + `engine-switch.ts` (المفاتيح داخل `Company.settings.rulesEngine`: `enabled` · `editor` · `winback.*`) · `pull.ts` + `pull-filter.ts` (يوصّل `center-pull.ts`) · `ai-read.ts` (الوضع الذكي) · `effects.ts` (POSTPONE/NOTIFY) · `oneoff.ts` + `ends.ts` (العابرة والتجارب تنتهي) · `quota-words.ts` · `templates.ts` · `today.ts`/`views.ts` (جدول اليوم والفحص) · `dryrun/` (جرّب على أمس) · `performance/` · `analysis/` (خريطة الحرارة، المقارنة، التجربة). الإثبات: `*.proof.test.ts` (يسوق `POST /api/confirmation/pull` الحقيقي) و`today.golden.test.ts` (المحرك مطفي = سحب اليوم). **الأبواب:** `src/app/api/settings/confirmation-center/rules-engine/` (الوثيقة · `switch` · `check` · `day-table` · `dry-run` · `performance` · `experiments` · `analysis` · `world`) و`src/app/api/confirmation/rules-editor/` (`options` · `library`). **المحرر (واجهة):** `src/components/confirmation/rules-editor/` — `shell/` · `data/` · `simple/` (بنّاء، مكتبة، ترتيب، نسخ، تحليل) · `pro/` (canvas، لوحات، خريطة مصغّرة، أدوات)؛ وبطاقة المفتاح `src/components/settings/RulesEditorSwitchCard.tsx`. الصفحة `confirmation/rules/page.tsx` بترسم المحرر لما `editor.enabled`، و`?classic=1` بترجّع القديمة. بوابة الاسترجاع: `winback-flow-gate.ts` · `winback-pool-pull.ts` · `returns-from-courier.ts` (سلة المرتجع). الخطة والتقارير: `docs/agents/rules-editor/` · قواعد المزج بـ`AGENTS.md` |
| المنتج والعروض | `product-*.ts` · `offers.ts` · `offer-*.ts` · `line-price.ts` · `post-order-offer.ts` · `reservation.ts` · `stock-*.ts` |
| صفحات الهبوط | `landing-*.ts` · `page-templates.ts` — **مسار المتجر والهبوط له وكيله، ما بنلمسه** |
| المتجر | `store-*.ts` · `storefront*.ts` · `system-themes.ts` — نفس القاعدة |
| الذكاء الاصطناعي | `ai.ts` · `ai-provider/` (`index.ts` الباب الوحيد · `catalogue.ts` المزوّدون والنماذج · `settings.ts` المخزَّن · `routing.ts` أي مزوّد ونموذج ومفتاح · `call.ts` النداء وحرّاس `localOnly`) · `ai-endpoint.ts` · `ai-prompts.ts` · `ai-rate.ts` · `ai-scope.ts` · `ai-vision.ts` |
| شركات الشحن | كلها تحت `couriers/`: المحوّلات (`logestechs.ts` · `manual.ts` · `apply-event.ts`؛ الحالات بتنسحب من API الشركة، والويب هوك ملغي) وفوقها منطق الإرسال والنقل والإلغاء والمدن (`dispatch.ts` · `transfer.ts` · `remote-cancel.ts` · `cancel-carryout.ts` · `send-reset.ts` · `change.ts` · `city-gaps.ts` · `city-id.ts` رمز مدينة المحافظة عند الشركة: المكتوب بالشاشة (إلا رقم منطقة تثبت قايمتهم إنه رقم منطقة وبس: بيتجاهله) وإلا من قايمتهم · `places.ts` · `scope.ts` · `score.ts` · `words.ts`). كانت `courier-*.ts` مفرودة بـ`src/lib/` وانتقلت بلا تغيير سلوك |
| التتبّع | `parcel-tracking/` (`alert.ts` · `filters.ts` · `list.ts` · `priority.ts` · `said.ts` «الشركة بتقول» · `sight.ts`) و`transit.ts` و`order-tracking.ts` = **تتبّع الطرود**. أما مجلد `tracking/` = **بكسلات الإعلانات** (كانت الكلمة بمعنيين، والآن لكل معنى مجلده) |
| الإعلانات | `ads/` (ميتا · تيك توك · سناب · يدوي) · `conversions/` (أحداث التحويل لميتا) · `campaign*.ts` |
| التكاملات | `telegram/` · `whatsapp/` · `v1/` (واجهة الأنظمة الخارجية) · `apps/` (الأحداث لنظام ٧) |
| المهام | `jobs/` |
| الأمان | `auth.ts` · `authorization.ts` · `secrets.ts` · `two-factor*.ts` · `passkey*.ts` · `csp.ts` |

## ٣. المال والمحافظ

كل حساب مال عنده بيت واحد. ما تحسبه بمكان تاني.

| الموضوع | الملف |
|---|---|
| حساب الطلب (السعر − الخصم + التوصيل) | `src/lib/money.ts` |
| سعر السطر | `src/lib/line-price.ts` |
| العملات وخاناتها | `src/lib/currencies.ts` · `src/lib/format.ts` · مكوّن `src/components/ui/Money.tsx` |
| الربح والكلفة | `src/lib/financial.ts` · `src/lib/unit-cost.ts` · `src/lib/profit-summary.ts` |
| العمولة | `src/lib/commission*.ts` (القواعد بيانات بتاريخ سريان) · مهمة `accrue-commission` |
| المحافظ (قيد عكسي، ما في حذف) | `src/lib/wallets.ts` · `src/lib/pay-from-wallet.ts` · أبواب `src/app/api/finance/wallets/` |
| شكل المحفظة (صورة · أيقونة · لون) | `src/lib/wallet-look.ts` (القوائم المسموحة و`walletLook`: الوحيدة اللي بتقرّر) · وجه واحد `src/components/ui/WalletPicture.tsx` · باب الرفع `src/app/api/finance/wallets/[id]/image/` · وباب الحفظ هو `PATCH` المحفظة بمفتاح `finance.wallets_manage` |
| كشف الشركة والمطابقة | `src/lib/settlement.ts` · `settlement-decisions.ts` · `settlement-difference.ts` · `match-integrity.ts` · `manual-statement.ts` · `hand-link.ts` · `statement-close.ts` (تسوية الطلبات عند الإغلاق، وعند الاعتماد لو مفتاح `per-line-settlement-switch.ts` شغّال؛ جملتو بـ`per-line-settlement-words.ts`) · أبواب `src/app/api/finance/statements/` |
| فرق التحصيل والخصومات | `src/lib/shortfall.ts` · `penalties.ts` · `penalty-service.ts` · مهمة `propose-penalties` |
| المخزون | `src/lib/stock-ledger.ts` · `stock-consumption.ts` · `reservation.ts` · الدلاء (متاح · محجوز · مشحون · مسلَّم، رقم مشتق بلا عمود ولا جدول): `stock-buckets.ts` (لكل منتج ولكل تركيبة ولكل مخزن، + `unattributedBuckets` = «غير موزّع») + `order-seal.ts › handedToCourierWhere` — الخطة `docs/agents/stock-buckets/PLAN.md` على الفرع `claude/gallant-albattani-ccuowl` (لسا ما اندمجت) |

إنشاء الطلب له أبواب معروفة: `src/app/api/orders/route.ts` (الداخلي) ·
`src/app/api/public/orders/` + `src/lib/public-order.ts` (المتجر والهبوط) ·
`src/lib/v1/order-intake.ts` (الأنظمة الخارجية) · `src/lib/telegram/order-creation.ts`
· `src/app/api/orders/ai-intake/` (الإدخال بالذكاء).

## ٤. المهام والعامل

- العامل عملية مستقلة عن الموقع: `scripts/worker.ts` (يبدأ من `docker-entrypoint.sh`،
  وبيوقف بـ`RUN_WORKER=false`).
- التعريفات: مجلد `src/lib/jobs/definitions/`، ملف لكل مهمة باسمها (`accrue-commission.ts` · `watchdog.ts`…)،
  و`index.ts` بيجمعهن ويصدّر `JOBS` و`jobByName` (اسم كل مهمة وفترتها وترتيبها بالقائمة ثابتين).
  المشترك بينهن بـ`shared.ts` (`activeStores` · `SKIP_AR`). التشغيل: `runner.ts`،
  الموعد: `schedule.ts`، نبض العامل: `heartbeat.ts`، التنبيه لما تفشل: `alerts.ts`.
- المهام: `release-stale-claims` · `accrue-commission` · `accrue-period-commission` ·
  `sync-courier-status` · `surface-postponed` · `stale-returns` · `closing-reminder` ·
  `deliver-app-events` · `deliver-conversions` · `propose-penalties` ·
  `escalate-change-requests` · `pull-ad-spend` · `daily-backup` · `watchdog`.
- مهمة وحدة شغّالة بالمرة (قيد جزئي بقاعدة البيانات `job_runs_one_running`).
- الصحة: `src/app/api/health/route.ts` و`src/app/api/health/worker/route.ts`.

## ٥. الأحداث لنظام ٧

- الأحداث الستة (`order.created` · `confirmed` · `shipped` · `delivered` · `returned`
  · `cancelled`) معرّفة بـ`src/lib/apps/events.ts`، وتسجيل التطبيقات بـ`registry.ts`
  و`contract.ts`، والتسليم بمهمة `deliver-app-events` بتوقيع HMAC.
- العقد المنسوخ حرفياً: `contracts/oms-app-events.v1/` (ما بيتعدّل هون، شوف
  `contracts/README.md`). عقد الميديا باير: `contracts/oms-mediabuyer.v1/`. باب مركز القيادة (قراءة مجمَّعة بلا زبون): `GET /api/v1/command/snapshot` ← `v1/command*.ts`، صلاحية `command.read`، عقدو `contracts/oms-command.v1/` وشرحو `docs/ops/COMMAND-DOOR.md`. الإنفاق اليومي لكل إعلان: `ads/daily.ts` (مهمة 06:00) ← جدول `ad_spend_days` ← `GET /api/v1/ad-spend`؛ وسوم الإعلان على طلبات الصفحات: `v1/ad-tags.ts` (شوف `docs/mediabuyer/pr-a-changelog.md`). PR-B: المخزون `v1/product-figures.ts` · الإشعار `v1/notify.ts` (بوابة تيليجرام) · «اوقف» `telegram/owner-commands.ts` ← `apps/events.ts` (`emitOwnerStop`، نفس طابور التطبيقات المثبّتة) — `docs/mediabuyer/pr-b-changelog.md`. PR-C: إعدادات واتساب وتيليجرام من الموقع (`lib/integration-settings.ts` ← جدول `integration_secrets`، والبيئة احتياط) — `docs/mediabuyer/pr-c-changelog.md`.
- يثبّتها: `src/lib/apps/events.test.ts` و`src/lib/apps/events-sites.test.ts`.

## ٦. الصلاحيات

| الطبقة | الملف |
|---|---|
| المحرّك (مصدر الحقيقة) | `src/lib/authorization.ts` (`authorize` · `requirePermission` · `can`) و`src/lib/rbac.ts` |
| حساب الصلاحية الفعلية (الدور + استثناءات المستخدم) | `src/lib/permissions-core.ts` · `user-permissions.ts` |
| كتالوج المفاتيح والأسماء القديمة | `src/lib/permission-catalog.ts` · `permission-aliases.ts` |
| فحص الواجهة (للراحة فقط، السيرفر هو القرار) | `src/lib/can.ts` · `src/hooks/useMayOpen.ts` |
| نطاق الرؤية (طلبات، منتجات، شركات شحن) | `src/lib/order-filters.ts` · `product-scope.ts` · `couriers/scope.ts` · `geo-access.ts` |
| الصفحات | `src/lib/page-guard.ts` + `route-registry.ts` |

## ٧. الذكاء الاصطناعي: محلّي فقط لبيانات الزبون

`aiChat({ localOnly: true })` بيرمي `AiNotLocal` قبل أي اتصال إذا المسار مش محلّي
(`src/lib/ai-provider/`). باب الإدخال بالذكاء (`/api/orders/ai-intake`) بيستعمله،
وإذا رفض يشتغل المحلّل العادي. التفاصيل بـ`AGENTS.md`.

## ٨. الحراس والاختبارات اللي بتثبّت البنية

حرس بيفشل إذا انكسرت القاعدة. شغّل المتعلّق بتغييرك قبل الدفع، والفحص الكامل بالـCI.

| القاعدة | الاختبار |
|---|---|
| كل باب بيسأل مين أنت | `src/lib/every-route-asks-who.test.ts` |
| مين مسموح يكتب مال الطلب | `every-money-writer-is-known.test.ts` · `money-written-once.test.ts` · `one-calculator.test.ts` · `money-decimals.test.ts` |
| التسوية والمخزون والحالة | `the-settlement-invariants.test.ts` · `the-inventory-invariants.test.ts` · `the-state-invariants.test.ts` |
| عقد الأحداث | `src/lib/apps/events.test.ts` · `events-sites.test.ts` |
| مهمة وحدة بالمرة | `src/lib/jobs/two-workers-one-job.test.ts` |
| أسماء المهام وفواصلها وترتيبها | `src/lib/jobs/definitions-are-pinned.test.ts` (إسقاط مهمة أو تغيير فاصل = أحمر) |
| الذكاء الاصطناعي | `ai-proposal-only.test.ts` · `ai-routing.test.ts` |
| شركات الشحن (أمر الفحص) | `npx vitest run src/lib/couriers src/lib/outbound-limit.test.ts src/lib/jobs/basha-statuses-come-from-the-api.test.ts src/app/api/webhooks/couriers src/app/api/delivery-providers src/components/settings/the-courier-code-box-shows-the-lists-default.test.tsx` (مساران قديمان بالجرد: `src/lib/courier-dispatch.test.ts` و`src/lib/courier-scope.test.ts` صارا داخل `src/lib/couriers/`) |
| تتبّع الطرود (أمر الفحص) | `npx vitest run src/lib/parcel-tracking src/app/api/ops/tracking src/components/screens/the-tracking-screen-pages-and-filters.test.tsx` |
| لا سر بمستودع | `no-secret-reaches-a-commit.test.ts` · `npm run scan:secrets` |
| لا شي مبني وما حدا بيستعمله | `nothing-unused-ships.test.ts` (مكوّنات، صفحات، أبواب، حزم، وتصديرات `src/lib` بسقف ما بيزيد: التصدير غير المستعمل الجديد بيفشل، والمخطَّط له بسبب مكتوب) |
| الواجهة | `the-frontend-invariants.test.ts` · `touch-targets.test.ts` · `western-digits.test.ts` · `arabic-refusals.test.ts` · `one-icon-family.test.ts` · `a-search-box-is-not-a-password.test.ts` |
| الجلب من الواجهة | `bare-fetch-ratchet.test.ts` (الدين بيتعدّ لكل ملف، ممنوع جديد) |
| جرد الأزرار والأسطر | `ui-inventory.test.ts` (مقابل `scripts/ui-inventory.json`) · `cleanup-inventory.test.ts` (مقابل `scripts/cleanup-inventory.json`، أرقام أسطر) |
| الميزانيات | `quality-gates.test.ts` (Tailwind) · `shop-budget.test.ts` · `public-first-load.test.ts` · `what-a-shopper-downloads.test.ts` |
| القوائم | `src/components/ui/the-list-kit.test.tsx` · `a-page-number-is-not-a-crash.test.ts` |

بعض الاختبارات بتقرأ نص ملف المصدر وبتطابقه حرفياً (مثلاً باب
`src/app/api/orders/[id]/route.ts` مذكور بأكتر من اختبار)، فنقل الشيفرة لازم
يخلّي هالنصوص مكانها.

## ٩. أين الباقي

| الشي | المكان |
|---|---|
| قواعد الشغل والمستودعات | `AGENTS.md` |
| النشر (يدوي) | `DEPLOY.md` · `docs/ops/DEPLOY.md` |
| المؤجَّلات والملاحظات (RV) | `BACKLOG_P2.md` · `DEFERRED.md` · `LAUNCH_LEDGER.md` |
| مخزون «مشحون» (الدلاء الأربعة، تقرير القراءة، تصحيح الهودي) | `src/lib/stock-buckets.ts` · `docs/ops/STOCK-BUCKETS.md` · `scripts/stock/buckets-report.ts` |
| شركات الشحن | `src/lib/couriers/README.md` |
| تلجرام | `docs/telegram.md` |
| المتجر وصفحات الهبوط | `docs/storefront/` (لوكيل المتجر) |
| الانتقال من نظام قديم | `docs/migration/` |
