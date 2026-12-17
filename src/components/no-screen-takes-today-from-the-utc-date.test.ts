import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * F-33 · A-115 — NO SCREEN TAKES «اليوم» FROM THE UTC DATE OF NOW.
 *
 * `toISOString().slice(0, 10)` of a moment is the UTC day: between 00:00 and 03:00 in Amman or Damascus it is still yesterday, so a
 * screen's «اليوم» was yesterday and its «بكرة» was today (the desk's postpone, the inline «بكرة», the shipment's «غداً», the expense
 * date, the closing, the commission month, the campaign editor). Every such line now goes through `store-day.ts` (`todayKey` ·
 * `dayKeyAfter` · `monthKey`) fed by the shell's `useStoreDayZone()` — the store's day when «يوم التقارير بتوقيت المتجر» is on, and
 * exactly the old UTC date when it is off.
 *
 * What is left is DISPLAY: a stored instant printed as its date, a file name, a deliberately-UTC experiment calendar, and a comment
 * that names the rule. Each is listed here by file and by the text of its line; a new derivation anywhere in `src/components` fails.
 */

const ROOT = join(process.cwd(), 'src', 'components');
const UTC_DAY = /toISOString\(\)\s*\.\s*(?:slice\(\s*0\s*,\s*(?:10|7)\s*\)|split\(\s*['"]T['"]\s*\)\s*\[\s*0\s*\]|substring\(\s*0\s*,\s*(?:10|7)\s*\))/;

/** File → a piece of each allowed line. Display only — none of them decides which day a figure or a default belongs to. */
const DISPLAY_ONLY: Record<string, string[]> = {
  // The rule itself, in a comment.
  'ui/DateRange.tsx': ['Never `toISOString().slice(0, 10)` of a moment'],
  // When a passkey was registered and last used — a stored instant printed as a date.
  'settings/PasskeySection.tsx': ['new Date(k.createdAt).toISOString().slice(0, 10)', 'new Date(k.lastUsedAt).toISOString().slice(0, 10)'],
  // The date of the closing that blocks this one — a stored date printed back.
  'screens/finance/ClosingScreen.tsx': ['new Date(r.blockedBy.date).toISOString().slice(0, 10)'],
  // A win-back row's stored dates printed back.
  'screens/WinbackScreen.tsx': ["new Date(iso).toISOString().slice(0, 10) : '—'"],
  // The name of a downloaded file.
  'screens/ShipmentsNewScreen.tsx': ['-to-ship-${new Date().toISOString().slice(0, 10)}.csv'],
  // The rules editor's experiment calendar works in UTC days on purpose (the audit did not count it).
  'confirmation/rules-editor/simple/analysis/ExperimentCard.tsx': ['date: at.toISOString().slice(0, 10)'],
};

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe('no screen takes «اليوم» from the UTC date of now', () => {
  it('every `toISOString().slice(0, 10)` left in src/components is a listed display line', () => {
    const offenders: string[] = [];
    for (const file of sources(ROOT)) {
      const rel = relative(ROOT, file).split('\\').join('/');
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (!UTC_DAY.test(line)) return;
          const allowed = (DISPLAY_ONLY[rel] ?? []).some((piece) => line.includes(piece));
          if (!allowed) offenders.push(`${rel}:${i + 1}: ${line.trim()}`);
        });
    }
    expect(offenders, 'شاشة بتاخد «اليوم» من تاريخ UTC — استعمل todayKey / dayKeyAfter / monthKey من store-day.ts مع useStoreDayZone()').toEqual([]);
  });

  it('the list of display lines holds nothing that is gone', () => {
    for (const [rel, pieces] of Object.entries(DISPLAY_ONLY)) {
      const text = readFileSync(join(ROOT, rel), 'utf8');
      for (const piece of pieces) expect(text.includes(piece), `${rel}: ${piece}`).toBe(true);
    }
  });
});
