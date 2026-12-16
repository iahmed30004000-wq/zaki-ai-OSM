/**
 * READING THE CUSTOMER'S OWN WORDS FOR THE DECISIONS THE BOT MAY NEVER GUESS — pure, so each rule is tested on its own.
 *
 * Ported from the landing confirmation chat (Zaki pages, `chat-words.ts`): the model PROPOSES a confirmation, and this code
 * decides whether the customer's latest message really is a clear yes. A «يمكن», a «بعدين», a yes followed by «بس…» is not.
 *
 * A clear yes is agreement and nothing else (F-30, A-087): a yes word beside a refusal said the dialect's way («ماني
 * موافق», «مانو مزبوط», «ما عاد بدي»), a request to cancel («الغوه تمام»), a «later» («تمام بحكيكم بكرا») or a question
 * («السعر مع التوصيل صح؟») is not one. Each list only ever REMOVES a yes: a real yes worded unusually is asked again or
 * handed to a person — the safe side. Whether a short list of agreement words should replace them is the owner's (D-23).
 */

/** Arabic folded for matching: no diacritics or tatweel, one alef, ى→ي, ة→ه, punctuation to spaces. */
export const norm = (s: string): string =>
  s
    .normalize('NFKC')
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ـ/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const AMBIGUOUS = /(^| )(يمكن|ممكن|بلكي|بفكر|خليني فكر|خليني افكر|رح فكر|بعدين|ان شاء الله|انشالله|انشاءالله|ان شالله|مش متاكد|مو متاكد|مانا متاكد|لسا|منشوف|بشوف|رح شوف|مدري|ما بعرف)( |$)/;
const BUT = /(^| )(بس|لكن|بدي غير|غير|عدل|عدلي|بدي بدل)( |$)/;
const NO = /(^| )(لا|لأ|لاء|مو|مش|ما بدي|مابدي)( |$)/;
/** A refusal said the Syrian/Jordanian way: «مني موافقة», «بطلت بدي ياه» (the «ما…» words are `negatedByMa`'s). */
const NO_DIALECT = /(^| )(مني|بطلت|بطلنا)( |$)/;
/** One word that starts with «ما» is the dialect's negation («ماني · مانو · مالو · مابدنا · مارح · ماعاد»), except these. */
const MA_WORDS_NOT_NEGATION = new Set(['ماشي', 'ماشاءالله', 'ماشالله', 'ماشاالله', 'ماشاء']);
/**
 * A request to cancel, whatever word the sentence ends on: «الغوه», «لغيه», «إلغاء», «كنسل», «cancel», «بلاها», «بلاش» —
 * never «الغالي».
 */
const CANCEL = /(^| )(ا?لغ(?!ال)[يوا]\S*|كنسل\S*|كانسل\S*|cancel\S*|بلاها|بلاش)( |$)/;
/** A «later»: tomorrow, in a while, wait, I will tell you / write back. */
const LATER = /(^| )(بكرا|بكره|بعد شوي|استنو|استنوا|استني|بحكيكم|بحكيلكم|بحكيك|بخبركم|بخبرك|برد عليكم|برد عليك|برجعلكم)( |$)/;
/**
 * «ما» is the dialect's negation: before a word («ما بدنا», «ما رح», «ما عاد») — except «ما شاء الله» / «ما شالله» and
 * «متل ما…» (as) — or as the start of one word («ماني», «مابدنا», «مارح»), except «ماشي» and «ماشالله».
 */
const MA_NOT_NEGATION_AFTER = new Set(['شاء', 'شا', 'شالله', 'شاالله']);
const MA_NOT_NEGATION_BEFORE = new Set(['متل', 'مثل', 'زي', 'كيف', 'حسب']);
function negatedByMa(t: string): boolean {
  const w = t.split(' ');
  return w.some((x, i) => {
    if (x === 'ما') return i + 1 < w.length && !MA_NOT_NEGATION_AFTER.has(w[i + 1]) && !(i > 0 && MA_NOT_NEGATION_BEFORE.has(w[i - 1]));
    return x.length > 2 && x.startsWith('ما') && !MA_WORDS_NOT_NEGATION.has(x);
  });
}
/**
 * A question: the raw text ends on «?» or «؟» (an emoji or a «!» after it still counts) — read before `norm` drops it.
 * The tail excludes «?؟» itself, so a long run of question marks is read in one pass.
 */
const QUESTION = /[?؟][^\p{L}\p{N}?؟]*$/u;
/** The yes words. «اي» is not among them: it is also «أي» (which), so it is a yes only alone or beside one of these. */
const YES = /(^| )(ايه|ايوه|ايوا|اكيد|نعم|تمام|موافق|موافقه|اكد|اكدو|اكدولي|اكدلي|اكديه|ابعت|ابعتو|ابعتوه|ابعتيه|ماشي|يلا|اوكي|اوك|ok|okay|yes|صح|صحيح|مزبوط|ثبت|ثبتو|ثبتي)( |$)/;
const ONLY_AY = /^(اي ?)+$/;

/** A clear yes to the confirmation question: no hedge, no «but», no no, no cancel, no «later», no question. */
export function explicitYes(text: string): boolean {
  const t = norm(text);
  if (!t || !(YES.test(t) || ONLY_AY.test(t))) return false;
  if (AMBIGUOUS.test(t) || BUT.test(t) || NO.test(t)) return false;
  if (NO_DIALECT.test(t) || negatedByMa(t) || CANCEL.test(t) || LATER.test(t)) return false;
  return !QUESTION.test(text);
}

/** The words the model quotes must really be in what the customer wrote. */
export function said(customerText: string, words: string): boolean {
  const w = norm(words);
  return !!w && norm(customerText).includes(w);
}

/** Whether a reply states this amount (Arabic or Latin digits, any thousands separator). */
export function mentionsAmount(text: string, amount: number): boolean {
  const latin = text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/٫/g, '.')
    .replace(/٬/g, ',');
  return (latin.match(/\d[\d,]*(\.\d+)?/g) ?? []).some((n) => Math.abs(Number(n.replace(/,/g, '')) - amount) < 0.001);
}

/** What the model wrote, made fit for WhatsApp: no reasoning block, no button markup, at most Meta's 4096 characters. */
export function cleanReply(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .replace(/<think>[\s\S]*$/g, '')
    .replace(/\[\[[^\]]*\]\]\s*$/g, '')
    .trim()
    .slice(0, 4096);
}
