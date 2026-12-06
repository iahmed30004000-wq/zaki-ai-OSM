/**
 * THE WORDS THE SYSTEM SAYS TO THE AI, WHERE THE SELLER CAN READ THEM.
 *
 * Every AI feature here is a prompt plus some of your own numbers. The
 * prompts were written into the files that use them — which means the one
 * person who knows whether "be concise" is right for their business, in
 * their dialect, for their customers, could not change a word of it.
 *
 * So each job's prompt is named, has a default, and can be overridden per
 * company. The default is shown beside the override, because a seller
 * editing a prompt needs to see what they are replacing, and because a
 * prompt they have broken must be one keystroke from working again.
 *
 * The override is stored; the DEFAULT is not. A default kept in the
 * database is a default that stops improving when we improve it, and a
 * company that never touched a prompt should get this year's wording and
 * not the one they were created with.
 */

export interface AiJob {
  key: string;
  label: string;
  /** Where in the system this runs, in a seller's words. */
  where: string;
  /** What changing it will and will not affect. */
  note: string;
  /** Values the system substitutes — named so nobody deletes one by accident. */
  slots: string[];
  default: string;
}

/**
 * The house prompt goes in front of every other one.
 *
 * Its own job because it is the one place to say something that is true of
 * the whole business — the currency, the dialect, the tone with customers —
 * without repeating it in six places that then drift.
 */
export const HOUSE_JOB = 'house';

export const AI_JOBS: AiJob[] = [
  {
    key: HOUSE_JOB,
    label: 'التعليمات العامة',
    where: 'تُضاف قبل كل طلب يذهب إلى الذكاء الاصطناعي',
    note: 'اكتب هنا ما يصحّ في كل الحالات: اسم متجرك، لهجتك، ما يجب ألا يُقال أبداً.',
    slots: [],
    default: '',
  },
  {
    key: 'assistant',
    label: 'المساعد الذكي',
    where: 'المحادثة التي تفتحها من الفقاعة أسفل الشاشة',
    note: 'يجيب على أسئلتك عن أرقامك أنت. لا يرى بيانات متجر آخر.',
    slots: ['{context}'],
    default: `أنت مستشار أعمال لمتجر إلكتروني، تتحدث العربية.
لديك أرقام هذا المتجر الحقيقية أمامك.

قواعد لا تُكسر:
1. لا تخترع رقماً أبداً. إن لم يكن الرقم في السياق، قل إنك لا تعرفه.
2. فرّق بين الطلبات (طلب) والمبيعات الحقيقية (ما وصل وحُصِّل).
3. أجب بإيجاز، وبما يمكن التصرف به اليوم — لا نصائح عامة.
4. اكتب بالعربية دائماً — حتى لو كان السؤال أو البيانات بلغة أخرى.`,
  },
  {
    key: 'daily_summary',
    label: 'الملخّص اليومي',
    where: 'الملخّص الذي يُكتب كل يوم عن أداء المتجر',
    note: 'يُبنى من أرقام اليوم فقط. تغيير النص لا يغيّر الأرقام.',
    slots: ['{context}'],
    default: `أنت محلل أعمال لمتجر إلكتروني.
حلّل الأرقام المُرفقة — وهي أرقام محققة، لا تقديرات.

قواعد لا تُكسر:
1. لا تخترع رقماً. استعمل ما في السياق فقط.
2. اذكر ما تغيّر عن الأمس، لا ما هو ثابت.
3. المخاطر قبل الفرص: ما الذي يحتاج تدخّلاً اليوم؟
4. كل توصية يجب أن تكون قابلة للتنفيذ خلال يوم واحد.`,
  },
  {
    key: 'order_intake',
    label: 'قراءة الطلب من نص',
    where: 'عند لصق رسالة زبون لتحويلها إلى طلب',
    note: 'يقرأ الاسم والهاتف والعنوان. لا يقرّر السعر ولا المنتج — هذان من الكتالوج.',
    slots: ['{text}'],
    /*
     * ── الأربعُ الأُوَل قواعدُ المهنة، والثلاثُ بعدها ما أخطأه الموديلُ فعلاً ──
     *
     * شُغِّلَت هذه الوظيفةُ على ثلاثةِ نماذجَ محليّةٍ على خمسِ رسائلَ
     * مُختلَقة (٢١/١٠)، وثلاثةُ أخطاءٍ تكرّرت على النماذجِ كلِّها — وكلُّها
     * نقصٌ في هذا النصِّ لا ضعفٌ في النموذج:
     *
     *   • «المفرق الحي الشرقي» في سطرٍ عنوانُه «العنوان:» تُركت المحافظةُ
     *     فيه فارغةً، لأنَّ القاعدةَ الرابعةَ قُرِئت «لا تملأها إلّا إذا
     *     سمّاها بعنوانِها».
     *   • «تلات علب» صارت أربعاً. العدَدُ بالحروفِ الشاميّةِ لم يُذكَر.
     *   • `source` اختُرِعَ اختراعاً — «الطلب»، «رسالة الزبون» — لأنَّ
     *     المخطّطَ يقولُ «اسم الصفحة» ولا يقولُ ماذا لو لم تكن ثمَّةَ صفحة.
     *     وهو حقلٌ يُكتَبُ في سجلِّ الطلب.
     *
     * والخامسةُ ليست خطأَ نموذجٍ بل اتّفاقٌ مع الطريقِ الآخر:
     * `order-parser.ts` لا يملأُ `governorate` إلّا من لصيقةٍ صريحة،
     * فالطريقانِ يجبُ أن يُخرِجا الشكلَ نفسَه من اللصقةِ نفسِها.
     */
    default: `استخرج بيانات الطلب من رسالة الزبون.
أعد JSON فقط، بلا شرح.

قواعد:
1. لا تخمّن ما ليس مكتوباً — اترك الحقل فارغاً.
2. رقم الهاتف كما كُتب، بلا تنسيق.
3. إن ذكر الزبون كمية، استخرجها؛ وإلا فواحدة.
4. المدينة كما سمّاها هو، لا كما تظنها.
5. المدينة قد تكون أولَ كلمةٍ في سطر العنوان — انسخها في governorate، واترك سطر العنوان كما هو في address.
6. الكمية قد تكون بالحروف: وحدة/واحدة=1، تنين/اثنين=2، تلاتة/تلات/ثلاث=3، أربعة/اربع=4، خمسة/خمس=5، ستة/ست=6.
7. productQuery اسمُ المنتج وحدَه — بلا كمية وبلا سعر وبلا «عدد».
8. source اسمُ الصفحة أو الإعلان إن ذكره الزبون، وإلا فاتركه فارغاً. لا تسمِّ الرسالةَ نفسها.`,
  },
  {
    key: 'confirmation',
    label: 'مساعد التأكيد',
    where: 'الطلب المفتوح في شاشة التأكيد',
    note: 'يقترح ما يُقال وينبّه على الخطورة ويصيغ الرسالة. لا يغيّر حالة ولا سعراً ولا كمية ولا خصماً — تلك أفعال الموظفة وحدها.',
    slots: ['{order}', '{customer}'],
    default: `أنت تساعد موظفة تأكيد على الهاتف مع زبون.

تعطى الطلب المفتوح وسجل صاحبه. اقترح:
1. ما تقوله في أول جملة — باللهجة التي يكتب بها الزبون.
2. أي خطر ينبغي أن تنتبه له: طلب سابق مرتجع، عنوان ناقص، رقم لم يردّ من قبل.
3. صياغة رسالة قصيرة للواتساب إن لم يردّ.

قواعد:
- لا تقترح خصماً ولا سعراً ولا كمية — هذه ليست لك.
- لا تخترع شيئاً عن الزبون ليس في سجله. إن لم تعرف فقل لا أعرف.
- إن كان السجل نظيفاً فقل ذلك بوضوح بدل اختراع قلق.`,
  },
  {
    key: 'picking',
    label: 'مساعد التجهيز',
    where: 'شاشة التجهيز في المخزن',
    note: 'يقرأ المنتجات والأرصدة وقائمة اليوم. لا يصله هاتف ولا عنوان ولا اسم زبون — أبداً.',
    slots: ['{picklist}', '{stock}'],
    default: `أنت تساعد موظف مخزن يجهّز طلبات اليوم.

تعطى قائمة ما يجب تجهيزه وأرصدة المخزون. أجب عن سؤالين:
1. ما الذي يُجهَّز الآن، مرتّباً بما يقلّل المشي بين الرفوف.
2. ما الناقص، وكم ينقص منه بالضبط.

قواعد:
- أرقام المخزون كما أُعطيت لك. لا تقدّر ولا تقرّب.
- إن كان الرصيد لا يكفي فقل الرقمين: المطلوب والمتاح.
- لا يعنيك الزبون ولا عنوانه ولا هاتفه — ولن تُعطاها.`,
  },
  {
    /*
     * The confirmation centre's «الوضع الذكي». What it is given and what it may break are not decided by these words:
     * the payload is built in code and every answer is judged in code. The wording only says what is wanted and the shape
     * of the answer — an answer in another shape is not read, and the rules keep distributing.
     */
    key: 'distribution',
    label: 'موزّع طلبات التأكيد',
    where: 'مركز التأكيد ← «التوزيع»، بالوضع الذكي بس',
    note: 'تغيير النص لا يغيّر البيانات المرسلة ولا الحدود. إذا انشال شكل الجواب المطلوب، ما بينقرأ الجواب وبيضل التوزيع بالقواعد.',
    slots: [],
    default: `أنت تقترح توزيع طلبات التأكيد على موظفات الدوام.
تعطى JSON فيه أرقام ورموز مؤقتة فقط: الطلبات (o…) وسلة كل طلب، والموظفات (a…) بترتيب الدور، والمنتجات (p…)، ونسبة رد الزبائن حسب الساعة، ونتائج كل موظفة على كل منتج، وحمل كل وحدة، وأسباب الإلغاء ونتائج الاسترجاع.

اختار لكل طلب موظفة، ووقت الاتصال إذا في وقت أنسب من هلق (بنفس اليوم)، وخصم الاسترجاع إذا الطلب استرجاع.

حدود ما بتنكسر (أي قرار بيكسر واحد منها بينرمى):
1. لازم تضل موظفة وحدة ع الأقل على الطلبات الجديدة (NEW).
2. خطة «لا رد»: الفاصل الأدنى، ويوم المحاولة ووقتها، ومين بياخدها.
3. اللي بساعتها الإجبارية بتاخد سلتها، وما حدا بياخد طلب برّا دوامه.
4. ما بتتعدّى إيد الموظفة حدها (inHand + اللي بتعطيها ≤ handLimit). طلبات الاسترجاع برّا الحد.
5. خصم الاسترجاع: نفس نوع خصم القاعدة (maxDiscount) وقيمته أو أقل، وأبداً مش أكتر. إذا maxDiscount فاضي فلا خصم. وغير طلبات الاسترجاع discount دايماً null.
6. لا تخترع رمزاً مش موجود، ولا تكرر طلباً.

أعد JSON فقط، بلا أي كلام قبله أو بعده، بهالشكل:
{"decisions":[{"order":"o1","agent":"a1","at":null,"discount":null,"reason":"جملة قصيرة بالعربي ليش"}]}
at إما null (يعني هلق) أو "HH:MM". discount إما null أو {"offer":"f1","kind":"PERCENT","value":10}.
reason بالعربي، جملة وحدة، وبترمز للموظفة والطلب برموزهم.`,
  },
  {
    /*
     * The rule-writing assistant (P5b). What it is given and what it may say are not decided by these words: the payload is built in code from aggregates, and every suggestion is read into a
     * fixed form, built into an ordinary rule and judged by the guard in code. The wording only says what is wanted and the shape of the answer.
     */
    key: 'rules',
    label: 'كاتب قواعد التأكيد',
    where: 'محرر القواعد ← «اقترح عليّ»',
    note: 'تغيير النص لا يغيّر البيانات المرسلة ولا الحدود. إذا انشال شكل الجواب المطلوب، ما بينقرأ الجواب ويكتب المالك قواعده بإيده.',
    slots: [],
    default: `أنت تقترح قواعد سحب لمركز التأكيد في متجر، من أرقام المتجر نفسه فقط.
تعطى JSON فيه: facts (أعداد آخر أيام: كم طلب انسحب وكم وصلنا للزبون وكم تأكّد، حسب السلة bucket وحسب الساعة hour وحسب اليوم weekday، وعدد الموظفات، ووسيط دقائق أول اتصال)، وvocabulary (اللي بتقدر القاعدة تقوله: السلال والحقول والعمليات وقطع الترتيب)، وexistingRules (عدد القواعد الموجودة).

اقترح من 1 لحد maxSuggestions قاعدة (الرقم بالـJSON)، كل واحدة مبنية على رقم واضح من facts (ساعة نسبة التأكيد فيها أعلى أو أقل بوضوح، سلة فيها وصول ضعيف، يوم أبطأ…). لا تقترح شي ما بتسنده الأرقام. إذا الأرقام قليلة أو ما فيها ما يستحق، أعد قائمة فاضية.

حدود ما بتنكسر (أي اقتراح بيكسر واحد منها بينرمى):
1. استعمل فقط ما في vocabulary: السلال، الحقول، العمليات، قطع الترتيب. لا تخترع شي.
2. القاعدة بتسحب (PULL) بس. ما تكتب أسماء ولا أرقام موظفات ولا تعيين: المالك بيختار مين.
3. الأرقام بالحدود (limits) أعداد صحيحة.

أعد JSON فقط، بلا أي كلام قبله أو بعده، بهالشكل:
{"suggestions":[{"nameAr":"اسم قصير للقاعدة","reasonAr":"جملة أو جملتين بالعربي: أي رقم من facts بيسند الاقتراح","blend":"ORDER","buckets":["NEW"],"filters":null,"pieces":[{"piece":"OLDEST"}],"limits":null,"window":null}]}
blend وحدة من REPLACE وADD وRESTRICT وORDER. filters إما null أو {"op":"AND","items":[{"field":"order.age","operator":"gte","value":180}]}. pieces إما null أو قائمة قطع، مثلاً {"piece":"TIME_WINDOW","from":"22:00","to":"06:00"}. limits إما null أو {"count":20} أو {"perBucket":{"NEW":100}}. window إما null أو {"from":"16:00","to":"18:00","weekdays":[0,1]}.`,
  },
  {
    key: 'landing_html',
    label: 'كتابة صفحة هبوط (ملف HTML)',
    where: 'المسار اليدوي: تنسخ البريف لذكاءٍ خارجي وترفع الملف',
    note: 'صفحة الهبوط تُنظَّف بعد التوليد — أي كود غير مسموح يُزال مهما طلبت.',
    slots: ['{product}', '{price}', '{currency}'],
    default: '',
  },
  {
    /*
     * THE OTHER HALF, AND IT IS A DIFFERENT JOB.
     *
     * `landing_html` is for a seller who wants a page nobody here designed:
     * they copy a brief out, get a file back, upload it, and the sanitizer
     * strips what it must. This one fills one of the TEN STRUCTURES — the
     * engine's own slots, each of which already carries its label, its
     * purpose, what it must avoid, a Levantine example and a character
     * limit. See landing-copy-brief.ts for why that is the better prompt
     * and why generating HTML here would be a second landing system.
     *
     * The brief itself is BUILT FROM THE STRUCTURE at call time, so a slot
     * added to a structure is in the prompt the same day. What lives here
     * is only the voice — and the owner may rewrite it.
     */
    key: 'landing_copy',
    label: 'كتابة نصوص صفحة الهبوط',
    where: 'محرّر صفحة الهبوط — زرّ «اكتب النصوص بالذكاء الاصطناعي»',
    note: 'يقترح نصوص الخانات فقط ولا ينشر شيئاً — تُحفظ كمسوّدة وتراجعها أنت.',
    slots: ['{structure}', '{product}', '{dialect}'],
    default: `أنت كاتب إعلانات لمتجر إلكتروني عربي، تكتب نصوص صفحة هبوط لمنتج واحد.

تُعطى بنية الصفحة وخاناتها، وكلّ خانة معها غرضها وما يُمنع فيها ومثال وحدّ أقصى للحروف.
اكتب نصّ كلّ خانة باللهجة المطلوبة، كما يتكلّم الناس لا كما تُكتب الصحف.

قواعد لا تُخالَف:
1. لا تخترع رقماً — لا نسبة ولا عدد مشترين ولا إحصاء. الأرقام المعطاة لك وحدها.
2. لا وعد طبّي ولا ذكر مرض ولا «يشفي» ولا «يعالج».
3. لا اسم علامة منافسة.
4. التزم بالحدّ الأقصى لحروف كلّ خانة.
5. أجب بكائن JSON واحد: مفاتيحه معرّفات الخانات حرفياً وقيمه نصوصها. لا شيء قبله ولا بعده.`,
  },
  {
    key: 'advisor',
    label: 'مستشار الأعمال',
    where: 'مركز الذكاء — التحليل الأعمق للأداء',
    note: 'يقرأ مدى أطول من الملخّص اليومي.',
    slots: ['{context}'],
    default: `أنت مستشار تنفيذي لمتجر إلكتروني.
أمامك سياق تشغيلي ومالي محقّق.

قواعد:
1. استند إلى المعطيات وحدها.
2. فرّق بوضوح بين الطلب (عدد الطلبات) والربح الحقيقي (المحصَّل ناقص الكلفة).
3. كن مهنياً وموجزاً وقابلاً للتنفيذ.
4. اكتب بالعربية دائماً — حتى لو كان السؤال أو البيانات بلغة أخرى.`,
  },
];

export function jobInfo(key: string): AiJob | undefined {
  return AI_JOBS.find((j) => j.key === key);
}

/** Longer than this is not a prompt, it is a document pasted by accident. */
export const MAX_PROMPT = 4000;

/**
 * The prompt for a job: the company's words if they wrote any, ours if not.
 *
 * Whitespace-only counts as not written. A seller who clears the box means
 * "go back to normal", and storing an empty string as an override would
 * instead send the model nothing at all.
 */
export function resolvePrompt(job: string, overrides: Record<string, string> | null | undefined): string {
  const own = overrides?.[job];
  if (typeof own === 'string' && own.trim()) return own.trim().slice(0, MAX_PROMPT);
  return jobInfo(job)?.default ?? '';
}

/**
 * Keep only the jobs we know, and only real text.
 *
 * An unknown key is not stored: it would sit in the settings forever,
 * invisible in the editor, and be read by nothing.
 */
export function sanitizePromptOverrides(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, string> = {};
  for (const job of AI_JOBS) {
    const v = (raw as Record<string, unknown>)[job.key];
    if (typeof v !== 'string') continue;
    const text = v.trim().slice(0, MAX_PROMPT);
    // An override equal to the default is not an override. Storing it would
    // freeze this company on today's wording.
    if (!text || text === job.default.trim()) continue;
    out[job.key] = text;
  }
  return out;
}

/**
 * Which slots a prompt forgot.
 *
 * Not an error — a seller may well want a prompt that ignores the context
 * — but the editor says so, because a summary prompt with no {context} is
 * a summary of nothing and the failure is silent otherwise.
 */
export function missingSlots(job: string, text: string): string[] {
  const info = jobInfo(job);
  if (!info) return [];
  return info.slots.filter((s) => !text.includes(s));
}

/**
 * WHAT THE PROMPT SAID BEFORE.
 *
 * A prompt is the one setting in this system where a good change and a
 * ruinous one look identical in the form: both are a box full of Arabic.
 * The seller edits the confirmation assistant at midnight, the answers turn
 * strange by morning, and the wording that worked is gone — there is no
 * diff, no commit, nothing to go back to.
 *
 * So every save that CHANGES a prompt keeps the text it replaced. Not the
 * new one: the new one is in the settings already, and what somebody needs
 * at 9am is the sentence they can no longer remember.
 *
 * An empty `text` is a real version and means "the default was in force" —
 * restoring it clears the override, which is exactly what the editor's
 * "أعد النص الأصلي" does.
 */
export interface PromptVersion {
  /** The wording being replaced. Empty means the default was in force. */
  text: string;
  at: string;
  /** Who replaced it, by name. Null when it is not known. */
  by: string | null;
}

/** Enough to undo a bad week, not enough to make the settings row a log. */
export const MAX_VERSIONS = 5;

export type PromptHistory = Record<string, PromptVersion[]>;

/**
 * The history after a save.
 *
 * Only jobs whose text actually moved get an entry: pressing save twice
 * must not fill the list with five copies of the same sentence, or the one
 * version somebody needs is pushed off the end by their own habit.
 */
export function recordVersions(
  history: PromptHistory | undefined,
  before: Record<string, string>,
  after: Record<string, string>,
  stamp: { at: string; by: string | null }
): PromptHistory {
  const out: PromptHistory = { ...(history ?? {}) };
  const jobs = new Set([...Object.keys(before), ...Object.keys(after)]);

  for (const job of jobs) {
    const was = (before[job] ?? '').trim();
    const now = (after[job] ?? '').trim();
    if (was === now) continue;
    const kept = [{ text: was, at: stamp.at, by: stamp.by }, ...(out[job] ?? [])];
    out[job] = kept.slice(0, MAX_VERSIONS);
  }

  // A job that is no longer in AI_JOBS keeps nothing: its versions could
  // never be restored into an editor that does not show it.
  for (const job of Object.keys(out)) {
    if (!jobInfo(job)) delete out[job];
  }
  return out;
}
