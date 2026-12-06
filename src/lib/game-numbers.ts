/**
 * ═══════════════════════════════════════════════════════════════════════
 * «أرقام اللعبة» — THE NUMBERS THE CODE USED TO LOCK, AS OWNER SETTINGS (GAME_MAP M12; PURE: NO IMPORTS, on purpose — the confirmation desk's bundle imports this file).
 *
 * `Company.settings.gameNumbers` is an additive optional JSON object: `{ [key]: number }`, only the keys the owner changed. A key that is absent (or the whole object)
 * answers the DEFAULT, which is the number the code held before — so with nothing stored every answer is byte-identical to before. The defaults live HERE and the old
 * constants (`CLAIM_CAPS`, `AUTO_RELEASE_BUSINESS_MINUTES`, …) are now built from them, so no number is typed twice.
 *
 * Every number has its range (inclusive, integers) and one Arabic sentence the validator prints. A stored value that is not exactly valid is ignored key by key (the
 * default answers) — never a half-read number. The ONE reader is `readGameNumbers` (`game-numbers-store.ts`); a caller asks it once per door or job.
 *
 * NOTHING HERE TOUCHES MONEY, ORDER CREATION OR A CONTRACT.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const GAME_NUMBERS_SETTINGS_KEY = 'gameNumbers';

export interface GameNumberDef {
  /** The unit shown beside the field, in Arabic. */
  unit: string;
  /** The card section. */
  group: string;
  /** A short Arabic label for the field. */
  label: string;
  /** What the number does, one plain sentence. */
  hint: string;
  default: number;
  min: number;
  max: number;
}

const G_HAND = 'اليد والاستلام';
const G_HEALTH = 'إنذارات صحة الطابور';
const G_BELL = 'تنبيهات الموظفة';
const G_DESK = 'الطلبات والتغييرات';
const G_BOT = 'بوت الواتساب';
const G_QUEUE = 'شاشة الطلبات الجديدة';

/** Every owner number, by key. A key is added here only together with the code that reads it. */
export const GAME_NUMBER_DEFS = {
  claimWithoutAttempt: {
    group: G_HAND, label: 'أقصى عدد طلبات بلا محاولة اتصال', unit: 'طلب', default: 40, min: 1, max: 200,
    hint: 'إذا صار بإيد الموظفة هالعدد من الطلبات اللي ما اتّصلت فيها، السحب بيوقف لحد ما تتصل.',
  },
  aiFactsDays: {
    group: G_DESK, label: 'كم يوم من الأرقام بيشوف كاتب القواعد', unit: 'يوم', default: 14, min: 7, max: 60,
    hint: 'زر «اقترح عليّ» بيبعت للموديل أرقام المتجر المجمّعة لآخر هالعدد من الأيام (أعداد فقط — لا اسم ولا هاتف ولا طلب).',
  },
  aiSuggestMax: {
    group: G_DESK, label: 'أقصى عدد اقتراحات «اقترح عليّ»', unit: 'اقتراح', default: 4, min: 1, max: 8,
    hint: 'كم قاعدة بيعرض الزر بالمرة. الاقتراح ما بينحفظ: المالك بيراجعو وبيضغط «احفظ».',
  },
  queuePageSize: {
    group: G_QUEUE, label: 'عدد الطلبات بالصفحة الواحدة بقوائم المراقبة', unit: 'طلب', default: 25, min: 5, max: 100,
    hint: 'كل سلة بشاشة «الطلبات الجديدة» بتنفتح على هالعدد من الطلبات، وزر «اعرض كمان» بيجيب نفس العدد. (الشاشة ما بترسم قائمة طويلة مرة وحدة.)',
  },
  claimTotal: {
    group: G_HAND, label: 'سقف اليد الكلي', unit: 'طلب', default: 500, min: 10, max: 2000,
    hint: 'أقصى عدد طلبات بتحملها الموظفة مع المحجوز إلها. (مستقل عن «حد اليد» اللي بيشتغل مع وضع الطلب يرجع فوراً.)',
  },
  autoReleaseMinutes: {
    group: G_HAND, label: 'انتهاء استلام طلب بلا محاولة', unit: 'دقيقة عمل', default: 90, min: 10, max: 600,
    hint: 'الطلب المستلَم وما انسجّل عليه ولا محاولة بيرجع للطابور بعد هالمدة من دقايق الدوام.',
  },
  pullPerHour: {
    group: G_HAND, label: 'وتيرة السحب بالساعة', unit: 'سحبة', default: 40, min: 10, max: 80,
    hint: 'أكتر عدد سحبات بتعملها الموظفة بأي ساعة متتالية (قاعدة «أرقام الموظفات» بتتجاوزه لموظفة معيّنة).',
  },
  healthBacklogAlert: {
    group: G_HEALTH, label: 'إنذار: طلبات «لا يرد» بالانتظار', unit: 'طلب', default: 150, min: 1, max: 5000,
    hint: 'إذا صار بالانتظار أكتر من هالعدد من طلبات «لا يرد» بيطلع إنذار.',
  },
  healthOldestDueHours: {
    group: G_HEALTH, label: 'إنذار: أقدم موعد حان وما حدا ماسكو', unit: 'ساعة', default: 24, min: 1, max: 720,
    hint: 'إذا أقدم إعادة اتصال حان موعدها صار لها أكتر من هالمدة بيطلع إنذار.',
  },
  healthCoverageMinutes: {
    group: G_HEALTH, label: 'إنذار: ما حدا عم يسحب', unit: 'دقيقة', default: 20, min: 5, max: 240,
    hint: 'خلال الدوام، إذا في طلبات جديدة وما سحب حدا هالمدة بيطلع إنذار.',
  },
  healthUnclaimedMinutes: {
    group: G_HEALTH, label: 'إنذار: طلب جديد بلا استلام', unit: 'دقيقة', default: 30, min: 5, max: 480,
    hint: 'خلال الدوام، إذا أقدم طلب جديد ما استلمو حدا هالمدة بيطلع إنذار.',
  },
  notifyDailyCap: {
    group: G_BELL, label: 'أقصى تنبيهات قواعد المركز للموظفة باليوم', unit: 'تنبيه', default: 5, min: 1, max: 50,
    hint: 'قاعدة بتطلب تنبيه بيوصل جرس الموظفة بس لهالعدد باليوم، عشان ما يمتلي الجرس.',
  },
  aiApplyMax: {
    group: G_DESK, label: 'أقصى اقتراحات الذكاء بضغطة وحدة', unit: 'اقتراح', default: 40, min: 1, max: 200,
    hint: 'كم اقتراح توزيع بينفّذ زر «خلّي الذكاء يوزّع» مرة وحدة.',
  },
  changeRequestSlaMinutes: {
    group: G_DESK, label: 'مهلة الرد على طلب تغيير', unit: 'دقيقة عمل', default: 120, min: 10, max: 1440,
    hint: 'طلب تغيير على طلب بيستنى الرد خلال هالمدة من دقايق الدوام قبل ما يتأخّر.',
  },
  twinConfirmWindowHours: {
    group: G_DESK, label: 'نافذة تنبيه «الطلب المكرّر المؤكَّد»', unit: 'ساعة', default: 72, min: 1, max: 720,
    hint: 'طلب جديد لنفس الزبون ونفس المنتج بيتنبّه إنو إلو توأم مؤكَّد إذا التوأم انعمل خلال هالمدة.',
  },
  twinsHeldMax: {
    group: G_HAND, label: 'أقصى طلبات نفس الزبون بتلحق السحبة', unit: 'طلب', default: 50, min: 1, max: 200,
    hint: 'لما موظفة بتسحب طلب، باقي طلبات نفس الزبون بتنحجز إلها لحد هالعدد (وبحدود مساحة يدها).',
  },
  maxAdvertisedTotal: {
    group: G_DESK, label: 'أقصى سعر إجمالي لطلب تيليجرام', unit: 'بعملة المتجر', default: 100_000, min: 1, max: 1_000_000_000,
    hint: 'سعر الطلب المكتوب برسالة تيليجرام إذا كان أكبر من هالرقم بيروح للمراجعة وما بينعمل طلب (حد أمان من غلطة كتابة).',
  },
  botMaxRepliesPerHour: {
    group: G_BOT, label: 'أقصى ردود بوت الواتساب بالساعة بكل محادثة', unit: 'رد', default: 20, min: 1, max: 200,
    hint: 'إذا ردّ البوت هالعدد بساعة وحدة بمحادثة وحدة، بيوقف وبيحوّل المحادثة للموظفة.',
  },
} as const satisfies Record<string, Omit<GameNumberDef, never>>;

export type GameNumberKey = keyof typeof GAME_NUMBER_DEFS;
export type GameNumbers = { readonly [K in GameNumberKey]: number };

export const GAME_NUMBER_KEYS = Object.keys(GAME_NUMBER_DEFS) as GameNumberKey[];

/** Today's numbers, from the definitions. */
export const GAME_NUMBER_DEFAULTS: GameNumbers = Object.freeze(
  Object.fromEntries(GAME_NUMBER_KEYS.map((k) => [k, GAME_NUMBER_DEFS[k].default])) as { [K in GameNumberKey]: number }
);

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const within = (n: unknown, d: { min: number; max: number }): n is number => typeof n === 'number' && Number.isInteger(n) && n >= d.min && n <= d.max;

/** The Arabic sentence of a refused number. */
export function gameNumberSentence(key: GameNumberKey): string {
  const d = GAME_NUMBER_DEFS[key];
  return `«${d.label}» لازم يكون رقم صحيح من ${d.min} لـ${d.max} (${d.unit}).`;
}

export type GameNumbersValidation = { ok: true; changed: Partial<Record<GameNumberKey, number>> } | { ok: false; error: string; field: string };

/**
 * THE WHOLE DOCUMENT, OR NOTHING: an object of known keys whose values are in range. A value equal to the default is accepted and dropped (the default answers anyway),
 * so «رجّع للافتراضي» is sending the default.
 */
export function validateGameNumbers(input: unknown): GameNumbersValidation {
  if (!isObject(input)) return { ok: false, field: 'gameNumbers', error: 'الأرقام لازم تنبعت ككتلة: اسم الرقم وقيمته.' };
  const changed: Partial<Record<GameNumberKey, number>> = {};
  for (const key of Object.keys(input)) {
    if (!(GAME_NUMBER_KEYS as string[]).includes(key)) return { ok: false, field: key, error: 'في رقم مش من أرقام اللعبة — ابعت الأرقام المعروفة بس.' };
    const k = key as GameNumberKey;
    if (!within(input[k], GAME_NUMBER_DEFS[k])) return { ok: false, field: key, error: gameNumberSentence(k) };
    if (input[k] !== GAME_NUMBER_DEFS[k].default) changed[k] = input[k] as number;
  }
  return { ok: true, changed };
}

/** A stored value as the numbers in force: each key that is exactly valid, else its default. Never throws. */
export function gameNumbersFrom(raw: unknown): GameNumbers {
  if (!isObject(raw)) return GAME_NUMBER_DEFAULTS;
  const out: { [K in GameNumberKey]: number } = { ...GAME_NUMBER_DEFAULTS };
  for (const k of GAME_NUMBER_KEYS) if (within(raw[k], GAME_NUMBER_DEFS[k])) out[k] = raw[k] as number;
  return out;
}
