import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { repoFile, stripComments } from './guard-source';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * WHAT AN AGENT'S «طلباتي» COSTS BEFORE SHE CAN WORK — the owner's ruling
 * 4/11 («طلباتي أخف»).
 *
 * The confirmation agents' screens hung. Part of it was the server (the risk
 * lookups, the polls that wrote); part was the screen itself: «طلباتي»
 * imported the order modal, the create-order modal, the assistant and the
 * whole «مؤجّلة» tab statically, so every agent downloaded all of them
 * before the first card was drawn — on a phone, on the line with a
 * customer. They load with `next/dynamic` now, the moment one is opened.
 * (The call-outcome sheet stays static on purpose: it must be there ON the
 * press of «اتصل».)
 *
 * This holds that, the way `public-first-load.test.ts` holds the shop: the
 * route's JavaScript as the browser gets it (the framework floor in
 * `rootMainFiles` + the chunks the route's own client-reference manifest
 * names), gzipped, against a ceiling taken from a measurement.
 *
 * ── AND IT IS LOUD WHEN IT CANNOT MEASURE ──
 *
 * Exactly as there: `REQUIRE_BUILD=1` (the CI «Payload budget» step, after
 * «Build») turns «no build» into a failure; locally, with no flag, it skips
 * and says so, so nobody is made to build before running the suite.
 * ═══════════════════════════════════════════════════════════════════════
 */

const dist = () => join(process.cwd(), process.env.NEXT_DIST_DIR || '.next');
const kb = (b: Buffer) => gzipSync(b, { level: 9 }).length / 1024;

/** The agent's desk, by its directory under `server/app`. */
const MINE = '(system)/(shell)/confirmation/mine';

/**
 * EVERY SCRIPT THE BROWSER FETCHES FOR ONE ROUTE, GZIPPED — the same reading
 * as `public-first-load.test.ts`'s `routeJs`, and the same refusals: a
 * missing or empty manifest THROWS, because «the build changed shape» must
 * never read as «the page got lighter».
 */
function routeJs(route: string): { count: number; total: number } {
  const dir = dist();
  const root = JSON.parse(readFileSync(join(dir, 'build-manifest.json'), 'utf8')) as { rootMainFiles?: string[] };
  const names = new Set<string>(root.rootMainFiles ?? []);
  if (names.size === 0) throw new Error('البيانُ بلا rootMainFiles — تغيّرَ شكلُ البناء، والقياسُ لم يحدث.');

  const manifest = join(dir, 'server', 'app', route, 'page_client-reference-manifest.js');
  if (!existsSync(manifest)) throw new Error(`لا بيانَ عميلٍ للمسار «${route}» — تغيّرَ شكلُ البناء.`);
  const own = [...readFileSync(manifest, 'utf8').matchAll(/static\/chunks\/[A-Za-z0-9._-]+\.js/g)].map((m) => m[0]);
  if (own.length === 0) throw new Error(`بيانُ «${route}» لا يُسمّي أيَّ قطعة — تغيّرَ شكلُ البناء.`);
  for (const n of own) names.add(n);

  let total = 0;
  let count = 0;
  for (const n of names) {
    const p = join(dir, n);
    if (!existsSync(p) || !statSync(p).isFile()) continue;
    total += kb(readFileSync(p));
    count++;
  }
  return { count, total };
}

const measurable = () => existsSync(join(dist(), 'build-manifest.json'));

function noBuild(): true {
  if (process.env.REQUIRE_BUILD === '1') {
    throw new Error(
      'لا يوجد بناءٌ لقياسِه و`REQUIRE_BUILD=1` مطلوبٌ هنا — هذه الخطوة تَجري بعدَ «Build» في ci.yml عن قصد. ' +
        'حارسٌ صامتٌ لأنّه لم يَقِس لا يُفرَّقُ عن حارسٍ نجح.'
    );
  }
  console.log('[طلباتي] لا بناءَ لقياسِه هنا — تخطٍّ محلّيّ. في CI يَجري بعدَ «Build» مع REQUIRE_BUILD=1.');
  return true;
}

describe('what an agent downloads before «طلباتي» draws', () => {
  /**
   * ── THE CEILING, AND THE MEASUREMENTS BEHIND IT ──
   *
   * MEASURED 2026-11-04 on this branch, gzipped, under Turbopack (what CI
   * and the production image build with), from a worktree with
   * `NEXT_TURBOPACK_ROOT=<the main checkout> NEXT_DIST_DIR=.next-verify
   * npx next build`:
   *
   *     before (static imports)   440.1 KB of JavaScript (28 files, floor and shell included)
   *     after  (next/dynamic)     405.5 KB (27 files)            −34.6 KB
   *
   * The order window, the create window, the assistant and the «مؤجّلة»
   * tab were checked absent from the after chunks by strings only they
   * carry (`/timeline`, `/lock`, `/api/orders/form-options`,
   * `/api/ai/confirmation`, `/api/confirmation/postponed`). Most of what is
   * left is the shell every staff screen pays and the desk itself.
   *
   * The ceiling sits a little over the measured «after», so the modals
   * creeping back into the first load trips it, and an ordinary change to
   * the screen does not.
   *
   * MOVED 2026-11-12, 410 → 411, MEASURED AGAIN. By then ordinary changes had used the room up: main read 409.9 KB (0.1 KB left,
   * CI «Payload budget», 52b00864 and 2c2cd6d7), and the pull panel's two boxes and one line («جديد» / «راجع», the owner's
   * «لسا مش مفصولة») cost +0.3 KB — 410.2 KB, 28 files, the same CI step (run 43245663332). The modals are still absent from the
   * chunks; this guard exists for the 35 KB they weighed, not for a third of a kilobyte. The line moves by the same rule —
   * measured, a little over, with the date and the cause beside it.
   *
   * MOVED 2026-11-13, 411 → 412, MEASURED AGAIN. The room was almost gone before this change (main read 410.9 KB, 0.1 KB left, the same
   * CI step), and the screens' polling gate — `lib/poll-gate.ts` and the three places that follow a request until it answers
   * (`useLiveRefresh`, the bell, «شغلك اليوم») — costs +0.3 KB: 411.2 KB, 28 files (CI «Payload budget», run 43444353216, #281). Same
   * reading as before: the order window, the create window, the assistant and the «مؤجّلة» tab are still absent from the chunks, and this
   * guard still exists for the 35 KB they weighed, not for a third of a kilobyte.
   *
   * MOVED 2026-11-15, 412 → 414, MEASURED AGAIN. «إثبات المكالمات» (Confirmation Center v2, step A) puts its rule on the three places an agent records a «لا يرد» — the
   * card (a lock, its sentence and a one-second tick that stops by itself), the call sheet (the same lock, and the «ردّ» / «اتصل لاحقاً» lines) and the postpone
   * dialog — and its Arabic sentences travel in `call-proof-words.ts`, a file with no imports. Main read 411.2 KB (CI «Payload budget», run 43444353216, #281; not
   * re-measured here: a second checkout cannot build under Turbopack through a symlinked node_modules); with the change a local `npm run build`, 15/11,
   * reads 413.3 KB, 28 files: +2.1 KB. Same reading as before: the order window, the create window, the assistant and the «مؤجّلة» tab are still absent from the
   * chunks (`ConfirmationActions` is the order window and is NOT in this route), and the ceiling sits a little over the measured value.
   *
   * MOVED 2026-11-15, 412 → 413, MEASURED AGAIN. «السلات المهجورة» (contract oms-lp.v1 §9) is a new line of the SHELL every staff
   * screen pays: its registry entry, its guide text, its glyph, and the menu badge's poll (`useNewCartsCount`) — 412.06 KB, measured
   * locally with `npm run build` then this file under REQUIRE_BUILD=1 (feat/abandoned-carts). The carts screens, their order form and
   * the modals are not in these chunks; the guard still exists for the 35 KB the modals weighed, not for a twentieth of a kilobyte.
   *
   * MOVED 2026-11-16, 414 → 416, MEASURED AGAIN, on the merge of the two lines above (feat/confirmation-v2 into main, which already carried the carts' 413).
   * Each paid for itself separately (v2: 413.5 KB; carts: +~0.9 KB of shell); together a real `next build` then this file under REQUIRE_BUILD=1 read 415.2 KB,
   * 28 files. Nothing new is in the route: the order window, the create window, the assistant and the «مؤجّلة» tab are still absent from the chunks.
   */
  /*
   * 19/11 (R19 — the ceilings come down): 416 → 413.34, MEASURED BY CI. The route's JavaScript, gzipped, as this file reads it
   * (the framework floor in `rootMainFiles` + the chunks of the route's client-reference manifest). CI's own «Payload budget» step
   * reads 413.328 KB (run 44471751451, on the head of this change); the ceiling is CI's reading rounded up to the next hundredth
   * (413.33) and then one hundredth more, 413.34, because 413.33 leaves only 2 bytes — and it is not a round figure. A local production build in a worktree
   * (`NEXT_TURBOPACK_ROOT=<the main checkout> NEXT_DIST_DIR=.next-verify` `next build`, which stops at the type-check step on a stale
   * shared database client after it has written its manifests) reads 413.09 KB, 28 files: about 0.24 KB LOWER than CI, so a local
   * build cannot set this number. Never above today's 416; from here it only holds or falls.
   *
   * MOVED 2026-11-19, 413.34 → 413.39, MEASURED BY CI, on the owner's word (the barcode authenticity checker, #407). CI's «Payload
   * budget» read main at 413.3 (run 44514324937, a4646b8) and this change at 413.384 KB, 28 files (run 44524518445, 348e4a1):
   * +0.056 KB. Nothing of the feature is in the route: its codes are a card of «إعدادات النظام», not a registry line; its verdict
   * reuses icons the dashboard already draws; and a local build of this change reads every one of the 28 files byte for byte
   * equal to main's. The 56 bytes are how CI's build splits the shared chunks once a new public route exists. The ceiling is
   * CI's reading rounded up to the next hundredth and then one more, as on 19/11. Still never above 416.
   */
  /*
   * MOVED 2026-11-30, 413.39 → 414.9, «شغلي» (the confirmation centre's stage 3). The room was 0.006 KB. The new screen is its own chunk
   * (`next/dynamic`, ssr off): its card, pull bar, tracker and lists are in no chunk of this route. What the route does gain is the wiring that
   * keeps ONE desk under two layouts — the second layout's call with its presses, the two presses the card never had («رقم خاطئ», «العميل أجاب»),
   * the filled «اتصال» of the contact strip and the late helper reading. NOT MEASURED LOCALLY (no production build is run on this machine): the
   * figure is an upper bound for CI's «Payload budget» step, which prints the real reading — bring the ceiling down to it. Still never above 416.
   */
  /*
   * MOVED 2026-12-17, 414.9 → 414.92, MEASURED BY CI, F-33 (one store-day everywhere, A-114/A-115). CI's «Payload budget» read
   * this change at 414.904 KB, 29 files (run 49971337589, 764258f5c): +0.004 KB over the ceiling. What the route gains is the
   * store-day helpers «شغلي» now reads for «اليوم» (`todayKey`/`dayKeyAfter` from `src/lib/store-day.ts`, which imports only
   * `business-calendar.ts`) and the shell's `StoreDayProvider`. The ceiling is CI's reading rounded up to the next hundredth and
   * then one more, as on 19/11. Still never above 416.
   */
  /*
   * MOVED 2026-12-17 (second), 414.92 → 415.09, MEASURED BY CI, F-33 after main took #823…#828. CI's «Payload budget» read this
   * branch merged with main at 415.069 KB (run 50028690370, 87ed77b): the store-day helpers «شغلي» reads, now on top of the chunk
   * split main's latest merges gave the shared shell. The ceiling is CI's reading rounded up to the next hundredth and then one
   * more, as on 19/11. Still never above 416.
   */
  /*
   * 17/12 (main red at 415.32 on f8d78c979, after #822): NOT MOVED. F-33 put `store-day.ts` and the shell's `StoreDayProvider` in the
   * first load (a local build of #822's parent read 414.789 KB, of f8d78c979 415.268, 29 files: +0.48). Instead of a higher line, the
   * three action dialogs («تأجيل» · «ألغِ» · «طلب تعديل», one file, `ActionDialogs.tsx`) load on demand like the windows below: with
   * them went the change-request form, its fields, intents, product picker and lines editor, and the store-day helpers only they read.
   * The same local build reads 404.250 KB, 28 files (−11.0 KB). The ceiling stays where CI put it; CI's next reading can bring it down.
   */
  /*
   * MOVED 2026-12-18, 415.09 → 405.25, AU-HF-1. After #833 CI's «Payload budget» read /confirmation/mine at 405.1 KB, 28 files (run
   * 50285301991, 81c64be0; the line prints one decimal, so the true reading is 405.05–405.15). The ceiling had stayed at 415.09 and
   * left ~10 KB that a later change could spend without anyone noticing — the very thing it is there to catch. 405.25 is the highest
   * reading that line can stand for (405.15), plus 0.10 for the few bytes a chunk-hash change moves. The line now prints three decimals, so CI's next reading is exact and this number can
   * follow it down. It goes down only: a change that grows the route moves a dialog on demand, never this line (the coordinator's
   * ruling, 17/12). Still never above 416.
   */
  const CEILING_KB = 405.25;

  it(`keeps /confirmation/mine at or under ${CEILING_KB} KB of JS, gzipped`, () => {
    if (!measurable()) return noBuild();
    const js = routeJs(MINE);
    console.log(
      `[طلباتي] JS ${js.total.toFixed(3)} (${js.count} ملف) ك.ب مضغوطة — السقف ${CEILING_KB}، ` +
        `المتبقّي ${(CEILING_KB - js.total).toFixed(3)}`
    );
    expect(
      js.total,
      `«طلباتي» صارت ${js.total.toFixed(3)} ك.ب — السقف ${CEILING_KB} مقياسٌ لا رقمٌ مستدير. ` +
        'هل رجعت نافذةٌ كبيرة استيراداً ثابتاً؟'
    ).toBeLessThanOrEqual(CEILING_KB);
  });

  it('and the measurement is of something — the floor alone is not a page', () => {
    if (!measurable()) return noBuild();
    const js = routeJs(MINE);
    expect(js.count, 'القياسُ ما لقِيَ غيرَ الأرضيّة').toBeGreaterThan(5);
    expect(js.total, 'القياسُ بلا بايتات').toBeGreaterThan(60);
  });
});

/**
 * AND THE CAUSE, HELD WITHOUT A BUILD — so a plain `npm test` catches a big
 * window coming back as a static import, before the budget step measures
 * what it costs.
 */
describe('«طلباتي» opens its big windows on demand', () => {
  const LAZY: Record<string, string> = {
    OrderDetailModal: '@/components/orders/OrderDetailModal',
    CreateOrderModal: '@/components/orders/CreateOrderModal',
    AssistantDialog: './confirmation/AssistantDialog',
    ConfirmationPostponedScreen: '@/components/screens/ConfirmationPostponedScreen',
    // The three action dialogs (17/12): drawn only after a press, and their file carries the change-request form and the store-day helpers.
    PostponeDialog: './confirmation/ActionDialogs',
    RejectDialog: './confirmation/ActionDialogs',
    ChangeRequestDialog: './confirmation/ActionDialogs',
  };
  const src = stripComments(repoFile('src/components/screens/ConfirmationMineScreen.tsx'));

  it.each(Object.entries(LAZY))('%s is a next/dynamic import, never a static one', (name, from) => {
    const esc = from.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    expect(src, `${name} رجع استيراداً ثابتاً`).not.toMatch(new RegExp(`^import \\{[^}]*\\b${name}\\b[^}]*\\} from '${esc}';`, 'm'));
    expect(src, `${name} ليس dynamic`).toMatch(new RegExp(`const ${name} = dynamic\\(`));
    expect(src).toMatch(new RegExp(`import\\('${esc}'\\)`));
  });

  it('and the screen imports next/dynamic itself', () => {
    expect(src).toMatch(/^import dynamic from 'next\/dynamic';$/m);
  });

  it('but the call sheet stays static — «شو صار؟» is there ON the press, not a chunk later', () => {
    expect(src).toMatch(/^import \{ CallOutcomeSheet, type LoggedOutcome \} from '@\/components\/confirmation\/CallOutcomeSheet';$/m);
    expect(src).not.toMatch(/const CallOutcomeSheet = dynamic\(/);
  });
});
