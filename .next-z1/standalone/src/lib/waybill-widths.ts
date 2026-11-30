/**
 * HOW MUCH WIDER «تصميمي» TAKES A TEXT TO BE than the ready designs' average does.
 *
 * `ems()` counts every Arabic letter the same, and a name of wide ones (س ش ص ض) runs a fifth over it, an emoji more than
 * twice. In a flow of blocks that costs a line; in a box of its own it spills onto the next box. So «تصميمي» sizes its
 * boxes on this: each letter at its own width in Tahoma, an Arabic letter wider at the end of a word.
 *
 * It is still an estimate, and nothing relies on it being right: the print page measures every box on the fonts it really
 * draws with, and an order that does not hold there prints design «أ» (`waybill-fit.ts`). This only keeps that rare.
 */

import { ems } from './waybill-designs';

/** `[inside a word, at its end]`, in ems of bold Tahoma, rounded up. */
const ARABIC: Record<string, [number, number]> = {
  ء: [0.45, 0.45], آ: [0.32, 0.32], أ: [0.32, 0.32], ؤ: [0.54, 0.54], إ: [0.32, 0.32], ئ: [0.46, 0.98], ا: [0.32, 0.32],
  ب: [0.46, 0.94], ة: [0.6, 0.6], ت: [0.46, 0.94], ث: [0.46, 0.94], ج: [0.76, 0.76], ح: [0.76, 0.76], خ: [0.76, 0.76],
  د: [0.55, 0.55], ذ: [0.55, 0.55], ر: [0.47, 0.47], ز: [0.47, 0.47], س: [1.18, 1.42], ش: [1.18, 1.42], ص: [1.04, 1.43],
  ض: [1.04, 1.43], ط: [0.87, 0.87], ظ: [0.87, 0.87], ع: [0.62, 0.72], غ: [0.62, 0.72], ـ: [0.3, 0.3], ف: [0.62, 1.03],
  ق: [0.62, 1], ك: [0.63, 0.86], ل: [0.44, 0.78], م: [0.67, 0.69], ن: [0.44, 0.79], ه: [0.62, 0.62], و: [0.54, 0.54],
  ى: [0.46, 0.98], ي: [0.47, 0.98], پ: [0.46, 0.94], چ: [0.76, 0.76], ژ: [0.47, 0.47], گ: [0.65, 1.02],
};
const MARK = /\p{M}|\p{Cf}/u;
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
/** Latin and its punctuation, and the Arabic block: what Tahoma draws at about an average letter. */
const plain = (code: number) => code < 0x250 || (code >= 0x600 && code <= 0x6ff);

/** The width of a text on one line, as a share of its type size, on the wide side. */
function wideEms(text: string, bold: boolean): number {
  const chars = [...text];
  let total = 0;
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    const arabic = ARABIC[c];
    if (arabic) {
      let next = i + 1;
      while (next < chars.length && MARK.test(chars[next])) next++;
      total += arabic[next < chars.length && ARABIC[chars[next]] ? 0 : 1] * (bold ? 1 : 0.9);
    } else if (c === ' ') total += 0.34;
    else if (MARK.test(c)) total += 0;
    else if (EMOJI.test(c)) total += 1.4;
    else if (c === '﷽') total += 7;
    else if (c === 'W' || c === 'm' || c === '%') total += bold ? 1.2 : 1;
    else if (c === 'M' || c === 'w' || c === '@' || c === '—') total += 0.95;
    else if (c >= 'A' && c <= 'Z') total += bold ? 0.78 : 0.72;
    else if (plain(c.codePointAt(0)!)) total += bold ? 0.66 : 0.6;
    else total += 1.5;
  }
  return total;
}

/**
 * The width to hand the ready designs' pieces for `text` in a space this wide: narrower by as much as the text runs over
 * their average, never wider.
 */
export function roomFor(width: number, text: string, bold: boolean): number {
  const average = ems(text, bold);
  return average > 0 ? width / Math.max(1, wideEms(text, bold) / average) : width;
}
