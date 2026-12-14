/**
 * THE DAILY SCORE MESSAGE — pure, one section per store, only that store's girls.
 *
 * Counts and the girls' own names only: no order, no customer name, no phone, no address, no amount. The same numbers the scorecard
 * (`agent-scorecard.ts`) counts for the day — pulled, confirmed, refused by her — and the rate it defines (confirmed ÷ confirmed + refused).
 * Girls are listed by name, never ranked (the scorecard's own rule). Nothing here reads a clock or the database.
 */

/** A name on one line: a line break or a run of spaces in a typed name cannot forge a line of the message. */
const oneLine = (v: string): string => v.replace(/\s+/g, ' ').trim();

export interface DigestGirl {
  name: string;
  /** سحبت — different orders she pulled from the queue today. */
  pulled: number;
  /** أكّدت — different orders she confirmed today. */
  confirmed: number;
  /** ملغي — different orders SHE refused today (a duplicate the rules cancelled is nobody's refusal). */
  refused: number;
}

export interface DigestStore {
  storeName: string;
  girls: DigestGirl[];
}

/** Telegram refuses a text over 4096 characters; a part stays well under so an emoji or two never tips it. */
export const DIGEST_PART_LIMIT = 3800;

const AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

/** confirmed ÷ (confirmed + refused) as a whole percent; null with no decisions. */
export function rateOf(confirmed: number, refused: number): number | null {
  const base = confirmed + refused;
  return base > 0 ? Math.round((confirmed / base) * 100) : null;
}

const pct = (rate: number | null): string => (rate === null ? '—' : `${rate}%`);

/** «الخميس 2026-12-14» from the local calendar parts of the day. */
export function dayLabel(parts: { year: number; month: number; day: number; weekday: number }): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${AR_DAYS[parts.weekday] ?? ''} ${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

function girlLine(g: DigestGirl): string {
  return `• ${oneLine(g.name)}: سحبت ${g.pulled} · أكّدت ${g.confirmed} · ملغي ${g.refused} · نسبة ${pct(rateOf(g.confirmed, g.refused))}`;
}

function storeSection(s: DigestStore): string[] {
  const lines = [`متجر: ${oneLine(s.storeName)}`];
  if (s.girls.length === 0) {
    lines.push('ما في نشاط اليوم');
    return lines;
  }
  const girls = [...s.girls].sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  for (const g of girls) lines.push(girlLine(g));
  const total = girls.reduce(
    (t, g) => ({ pulled: t.pulled + g.pulled, confirmed: t.confirmed + g.confirmed, refused: t.refused + g.refused }),
    { pulled: 0, confirmed: 0, refused: 0 },
  );
  if (girls.length > 1) {
    lines.push(`المجموع: سحب ${total.pulled} · أكّد ${total.confirmed} · ملغي ${total.refused} · نسبة ${pct(rateOf(total.confirmed, total.refused))}`);
  }
  return lines;
}

/**
 * The message as one or more parts (a part never splits a store's section unless one store alone is too long). A store with no
 * girl is a line saying so, so a quiet store is never mistaken for a store that was forgotten.
 */
export function formatDigest(day: string, stores: DigestStore[]): string[] {
  const head = `سكور التأكيد — ${day}`;
  if (stores.length === 0) return [`${head}\nما في متاجر.`];
  const sections = stores.map((s) => storeSection(s).join('\n'));

  const parts: string[] = [];
  let current = head;
  for (const section of sections) {
    const pieces = section.length > DIGEST_PART_LIMIT ? splitLong(section) : [section];
    for (const piece of pieces) {
      if (current.length + 2 + piece.length > DIGEST_PART_LIMIT && current !== head) {
        parts.push(current);
        current = `${head} (تابع)`;
      }
      current += `\n\n${piece}`;
    }
  }
  parts.push(current);
  return parts;
}

/** One store with so many girls it alone passes the limit: cut at line ends, the store's name repeated on the next part. */
function splitLong(section: string): string[] {
  const [title, ...rest] = section.split('\n');
  const out: string[] = [];
  let cur = title;
  for (const line of rest) {
    if (cur.length + 1 + line.length > DIGEST_PART_LIMIT) {
      out.push(cur);
      cur = `${title} (تابع)`;
    }
    cur += `\n${line}`;
  }
  out.push(cur);
  return out;
}
