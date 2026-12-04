import { describe, expect, it } from 'vitest';
import { dashboardFiles, stripComments, themeExempt } from './guard-source';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { CHART_SERIES, SYSTEM_THEMES } from './system-themes';

/**
 * THE GATES, CHECKED RATHER THAN CLAIMED.
 *
 * Most of the redesign's promises already have a guard of their own, next
 * to the thing they guard — contrast beside the palette, mirroring beside
 * the icons, the press beside the button. This file holds the ones that
 * had nowhere else to live, and the ones nobody had written at all.
 *
 * What it deliberately does NOT do is restate a gate another file already
 * enforces. A promise checked in two places is a promise that gets edited
 * in one of them.
 */

const css = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

/**
 * ARABIC IS NOT LATIN, AND THE TWO RULES THAT BREAK IT.
 *
 * `letter-spacing` pulls a joined script apart — the letters of a word
 * stop touching, and an Arabic word whose letters do not touch is a word
 * the eye has to assemble. `text-transform` has no meaning at all in a
 * script with no cases, and `uppercase` on Arabic is a rule that does
 * nothing except catch the Latin caught up in it.
 */
describe('Arabic text', () => {
  it('is never spaced out or case-transformed', () => {
    const sheet = css('src/app/(system)/system.css');
    // The blanket guard, in one place, so no screen has to remember.
    expect(sheet, 'لا قاعدة تحمي الحرف العربيّ من التباعد').toMatch(
      /\[lang=["']?ar|:lang\(ar\)|\*\s*\{[^}]*letter-spacing:\s*0\s*!important/
    );
    expect(sheet).toContain('letter-spacing: 0 !important');
    expect(sheet).toContain('text-transform: none !important');
  });

  it('and no screen re-applies either to Arabic of its own', () => {
    const offenders: string[] = [];
    for (const { rel, src } of dashboardFiles()) {
      for (const [i, line] of stripComments(src).split('\n').entries()) {
        if (!/[\u0600-\u06FF]/.test(line)) continue;
        if (/\btracking-(?:tighter|tight|wide|wider|widest|\[)/.test(line) || /\buppercase\b|\bcapitalize\b/.test(line)) {
          offenders.push(`${rel}:${i + 1}`);
        }
      }
    }
    expect(offenders, `تباعدٌ أو تحويلُ حالةٍ على نصٍّ عربيّ:\n${offenders.slice(0, 15).join('\n')}`).toEqual([]);
  });
});

/**
 * A CHART'S COLOURS MEAN «ANOTHER SERIES», NOT «SOMETHING IS WRONG».
 *
 * Red means money lost and green means collected, everywhere in this
 * product. A chart that draws its third line in the red reserved for a
 * loss has told the reader something it did not intend, and the reader
 * believes it — semantic colour is learned, and it is learned once.
 */
describe('a chart series', () => {
  it('never borrows a semantic hue', () => {
    const clash: string[] = [];
    for (const theme of SYSTEM_THEMES) {
      const semantic = new Set(
        ['destructive', 'success', 'warning'].map((k) => theme.vars[k].toLowerCase())
      );
      for (const key of CHART_SERIES) {
        if (semantic.has(theme.vars[key].toLowerCase())) clash.push(`${theme.key}: ${key}`);
      }
    }
    expect(clash, `لونُ مخطّطٍ يحمل معنًى دلاليّاً: ${clash.join('، ')}`).toEqual([]);
  });

  it('and every theme defines the whole series', () => {
    for (const theme of SYSTEM_THEMES) {
      for (const key of CHART_SERIES) {
        expect(theme.vars[key], `${theme.key}: ${key} مفقود`).toBeTruthy();
      }
    }
  });
});

/**
 * THE BRAND SHOWS ITSELF ONCE, ON THE WAY IN.
 *
 * The banner, the gradient and the mark belong to sign-in and the pickers
 * — the three moments where nothing is being measured. On a data screen
 * they are decoration competing with a number somebody is reading.
 */
describe('brand imagery', () => {
  it('appears on the entry screens and nowhere else', () => {
    const offenders: string[] = [];
    for (const { rel, src } of dashboardFiles()) {
      // The way IN: sign-in, register, the two password screens, and the
      // country/store pickers. Plus the frame that names the app's own
      // icon for an installed tab, and the sidebar's 44px lockup — a mark,
      // not imagery.
      const ENTRY = /(?:login|register|forgot-password|reset-password|pending)\/page\.tsx$|BrandStage|EntryPicker|Sidebar\.tsx$|\(system\)\/layout\.tsx$/;
      if (ENTRY.test(rel)) continue;
      const body = stripComments(src);
      if (body.includes('/brand/banner')) offenders.push(`${rel}: البانر`);
      // `logo.svg` was the placeholder, and it is gone: the mark is now
      // `/brand/mark.png`, lifted from the supplied lockup. A guard still
      // watching the old filename would pass on every screen for the
      // reason that no screen can use it — which is not a guard.
      if (/brand\/mark\.png/.test(body)) offenders.push(`${rel}: العلامة`);
    }
    expect(offenders, `صورةُ علامةٍ على شاشة بيانات:\n${offenders.join('\n')}`).toEqual([]);
  });

  it('and the installed app uses the same mark', () => {
    const manifest = JSON.parse(readFileSync(join(process.cwd(), 'public/manifest.webmanifest'), 'utf8'));
    expect(manifest.icons?.length, 'لا أيقونةَ للتطبيق المثبَّت').toBeGreaterThan(0);
    for (const icon of manifest.icons) {
      expect(existsSync(join(process.cwd(), 'public', icon.src.replace(/^\//, ''))), `${icon.src} مفقود`).toBe(true);
    }
  });
});

/**
 * A PRESS ANSWERS WITHIN 80 MILLISECONDS.
 *
 * Not 150, which is where this started: at 150ms the control is still
 * moving when the finger has already left it, and «did that register» is
 * exactly the question a second press answers.
 */
describe('the press', () => {
  it('starts and finishes inside 80ms', () => {
    const sheet = stripComments(css('src/app/(system)/system.css'));
    const m = /transition:\s*transform\s+(\d+)ms/.exec(sheet);
    expect(m, 'لا انتقال على الضغط').toBeTruthy();
    expect(Number(m![1]), 'الاستجابة أبطأ من أن تُحسّ كضغطة').toBeLessThanOrEqual(80);
  });
});

/**
 * WHOEVER LOCKS THE PAGE'S SCROLL PUTS IT BACK AS THEY FOUND IT.
 *
 * Two components take this lock — the dialog and the phone's drawer. The
 * drawer always saved the previous value and restored it; the dialog wrote
 * `'unset'`, which is not «what it was» but «scrollable». So a dialog opened
 * and closed above an open drawer handed the page its scroll back underneath
 * it.
 *
 * A literal is always wrong here, because the writer cannot know whether
 * somebody else is already holding the lock.
 */
describe('a scroll lock', () => {
  it('restores the value it found, wherever one is taken', () => {
    const offenders: string[] = [];
    for (const { rel, src } of dashboardFiles()) {
      const body = stripComments(src);
      if (!/body\.style\.overflow\s*=\s*'hidden'/.test(body)) continue;
      if (!/const \w+ = document\.body\.style\.overflow/.test(body)) {
        offenders.push(`${rel}: يقفل التمرير ولا يقرأ قيمته أوّلاً`);
      }
      const literal = /body\.style\.overflow\s*=\s*'(?:unset|auto|visible|scroll|)'/.exec(body);
      if (literal) offenders.push(`${rel}: يُعيد التمرير إلى ${literal[1] || "''"} لا إلى ما وجده`);
    }
    expect(offenders, `قفلُ تمريرٍ لا يُعاد كما كان:\n${offenders.join('\n')}`).toEqual([]);
  });
});

/**
 * ONE COMPONENT LIBRARY.
 */
describe('the component library', () => {
  it('is this one — no second kit, and no ripple to suppress', () => {
    const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8'));
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    for (const kit of ['@mui/material', '@mui/base', 'antd', 'react-bootstrap', '@chakra-ui/react']) {
      expect(deps, `${kit}: مكتبة مكوّنات ثانية`).not.toContain(kit);
    }
  });
});

/**
 * NO HARDCODED SPACING OR FONT SIZE OUTSIDE THE TOKENS.
 *
 * Tailwind's own scale IS the spacing token set — `p-4` is a token, and
 * forbidding it would forbid the design system. What this refuses is the
 * arbitrary value: a padding of 13px, a font of 15px, a gap of 7px written
 * in brackets: a number somebody measured once, which no other screen will
 * ever match.
 */
describe('spacing and type', () => {
  const ALLOWED = [
    // Layout maths that is not a spacing choice: a viewport fraction, a
    // safe-area inset, a variable, a percentage, a fixed panel width.
    /^\d+(\.\d+)?(vh|vw|dvh|svh)$/,
    /^calc\(/,
    /^var\(/,
    /^env\(/,
    /^\d+%$/,
    /^min\(|^max\(/,
    // A colour written into a `text-[…]`. It is a palette question, and
    // `one-palette` asks it — including which third-party brands are
    // allowed to keep their own.
    /^#[0-9a-fA-F]{3,8}$/,
  ];

  it('use the scale, never a number somebody measured once', () => {
    const offenders: string[] = [];
    // Space and type size only. Colour has `one-palette`, and
    // letter-spacing has the Arabic rule above — a Latin wordmark is
    // allowed to be tracked out, and an Arabic word never is.
    const PROP = /(?<![\w-])(?:p|px|py|pt|pb|ps|pe|m|mx|my|mt|mb|ms|me|gap|gap-x|gap-y|space-x|space-y|text|leading)-\[([^\]]+)\]/g;
    for (const { rel, src } of dashboardFiles()) {
      // The page editor keeps its own type sizes — 43 of them, off the
      // scale, and bringing them onto it is a restyle. See `THEME_EXEMPT`.
      if (themeExempt(rel)) continue;
      for (const [i, line] of stripComments(src).split('\n').entries()) {
        for (const m of line.matchAll(PROP)) {
          const v = m[1];
          if (ALLOWED.some((rx) => rx.test(v))) continue;
          offenders.push(`${rel}:${i + 1}  ${m[0]}`);
        }
      }
    }
    expect(offenders, `قياسٌ خارج السلّم:\n${offenders.slice(0, 25).join('\n')}`).toEqual([]);
  });
});

/**
 * AND WHAT THE BROWSER DOWNLOADS.
 *
 * Measured from the build, not asserted from memory.
 *
 * CSS is met with room: 98.5 KB raw, 16.4 KB gzipped, against 100.
 *
 * ICONS MISS, BY 2.7 KB, AND THE NUMBER TOOK THREE TRIES TO GET RIGHT.
 * The first measurement summed every icon definition in the product —
 * 36 KB — which answers «how many concepts does this draw», not «what
 * does a browser fetch». The second guessed that per-route splitting
 * would save most of it. It does not: the bundler puts 231 of the icon
 * paths in ONE shared chunk, so nearly every page pays nearly all of it.
 * The shipped figure is 32.7 KB gzipped of path data against a 30 KB
 * target.
 *
 * Closing it by drawing fewer things was examined and refused. 65 icons
 * are drawn in a single place, and reading them one by one they are not
 * duplicates — the hamburger, the filter funnel, the fullscreen pair,
 * cash against a bank card, three arrows pointing three ways. Deleting
 * distinctions to save 8% is the kind of tidiness that costs meaning.
 *
 * What is guarded instead, in `icon-inventory.test.ts`: nothing is
 * imported and never drawn, and a fill is only ever an active state. Both
 * found something. The remaining 2.7 KB is a delivery question — a sprite
 * would move the paths out of JavaScript — and that is an architecture
 * change across 239 call sites, not a cleanup.
 */
describe('the payload', () => {
  /**
   * A RATCHET AT THE MEASURED SIZE, AND NOT THE ROUND NUMBER ANY MORE.
   *
   * This asserted «under 100 KB» and the comment above records 98.5 KB when
   * it was written. MEASURED 2026-10-11, the first time a production build
   * existed in the tree for this assertion to read: **102.58 KB**. The gate
   * only runs when `.next/static` is present, so the four kilobytes it grew
   * were invisible for as long as nobody built before running the suite —
   * which is the real defect here, and it is why this now pins the number.
   *
   * WHAT THE 102.58 IS, measured rather than guessed:
   *
   *   85.8 KB — Tailwind's generated utilities, 1245 rules. This is what
   *   the screens actually use; it grows with the product and shrinking it
   *   means using fewer distinct utilities, not configuring anything.
   *
   *   16.8 KB — `system.css`, which ships FOUR palettes in the first load:
   *   `ops`, `day`, `calm` and `auto`. One is active for any given reader
   *   and the other three are dead weight — about 4.2 KB each.
   *
   * SO THE BUDGET IS REACHABLE, and the route to it is named: move the
   * non-default palettes out of the first-load sheet and attach the chosen
   * one. That is a build change with a real risk of a flash of the wrong
   * theme, so it is a job of its own and not a line in a guard.
   *
   * Until then this is a RATCHET: the number cannot grow. A screen that
   * adds a new utility combination fails here, which is the whole point —
   * and it is already proved to work, because the screen added on the day
   * this was written (`BenchScreen`) moved it by ZERO, measured before and
   * after, by reusing utilities the product already had.
   *
   * ── 102.6 → 102.61, AND WHERE THE 5 BYTES CAME FROM ──
   *
   * Stage 1 (PR #3) landed 105,067 bytes, which is 102.6045 KB — four and
   * a half bytes past a ratchet set at 102.6. Measured on `main` itself,
   * with `.next/static` deleted first so no stale chunk could be counted:
   * `main` fails this, and the branch that found it moved the number by
   * ZERO (every utility its new control uses was already in the sheet).
   *
   * The ratchet is therefore re-pegged to the truth rather than to a
   * number nothing has satisfied since that merge — a red guard nobody can
   * make green stops being read.
   *
   * ── IT USED NOT TO FIRE IN CI AT ALL ──
   *
   * The tests run BEFORE the build, so `.next/static` did not exist and
   * the `existsSync` check below returned early: this measured nothing on
   * every pull request and every push, which is how a ratchet was crossed
   * without anybody seeing it. A guard that is silent when it cannot
   * measure is indistinguishable from a guard that passed.
   *
   * The order stays — «fails cheapest first» is right, and nobody should
   * wait through a production build to be told about a typo. Instead
   * `.github/workflows/ci.yml` runs this one file AGAIN after the build,
   * with `REQUIRE_BUILD=1`, and that flag turns the early return into a
   * FAILURE: under it, «there is no build to measure» is itself the bug.
   * Locally, with no flag, it still skips — nobody is made to build
   * before running the suite.
   */
  /*
   * ── 102.61 → 96.03, AND THE 6.5 KB CAME FROM THE FONTS ──
   *
   * A ratchet that only ever holds is half a ratchet: when the sheet
   * SHRINKS, the slack has to be taken away or the next screen spends it
   * without anybody choosing to.
   *
   * `src/app/(system)/fonts.ts` moved from `next/font/google` to
   * `next/font/local`. Google's loader writes an `@font-face` block per
   * script per weight with a `unicode-range` on each — and it was writing
   * them for cyrillic, cyrillic-ext, latin-ext and vietnamese, which no
   * screen in this product renders. Measured on a clean build, with
   * `.next-verify` deleted first:
   *
   *     before   105,028 bytes   102.566 KB   19 woff2 files
   *     after     98,329 bytes    96.024 KB   10 woff2 files
   *
   * Nine font files and 6.5 KB of stylesheet, for subsets nobody reads.
   * The number below is the measurement, not a round figure, and it is
   * re-pegged the same way it was last time: to the truth.
   */
  /*
   * ── 96.03 → 96.13, AND THE 101 BYTES BOUGHT «قاعدة الاحتساب» ──
   *
   * Every indicator card now states how its figure is worked out, behind
   * a `<details>` the person can open on a phone — the owner's rule for
   * every indicator, and not decoration: «نسبة التأكيد ٩٧٪» means one
   * thing out of the orders that were DECIDED and another out of every
   * order created, and the second falls whenever intake speeds up.
   *
   * A disclosure brings the platform's own marker with it — a triangle in
   * Chrome, a disc in Safari, on the wrong side in RTL — so it is hidden
   * in the element defaults in `system.css`. The first version used
   * `list-none` and `group` as utilities instead: both were used nowhere
   * else in the product, measured +32 bytes, and this ratchet caught
   * them. Two CSS rules in the defaults cost 101 bytes once and apply to
   * every disclosure this product ever draws, rather than per element.
   *
   * Measured on a clean build:  98,329 → 98,430 bytes.
   *
   * The number is the measurement, not a round figure, and it is re-pegged
   * the same way it was the last two times: to the truth. Growth here is
   * meant to be DELIBERATE and recorded — which this is — not impossible.
   */
  /*
   * ── 96.13 → 93.90, AND EIGHT NEW THEMES WENT IN AT THE SAME TIME ──
   *
   * The owner asked for eight more palettes. Eleven palettes in this file
   * is about ten kilobytes of colours that nine people in ten never see —
   * and the failure message below has said all along that the way down is
   * «فصلُ لوحاتِ الألوانِ غيرِ المختارة». So that is what was done
   * instead of re-pegging upward:
   *
   *   `system.css` keeps the DEFAULT — under `:root` as well, so a page
   *   rendered outside the system layout still has colours — and
   *   «تلقائي», which has to be answered by a media query or a phone in
   *   night mode is shown a white screen at four in the morning.
   *
   *   Every other palette is written into the document by `SystemFrame`,
   *   one rule for the one theme that person chose, in the same HTML
   *   response. The first paint is still right: no script, no flash.
   *
   * Measured on a clean build, eleven palettes in the product:
   *
   *     before (3 palettes)   98,430 bytes   96.123 KB
   *     after  (11 palettes)  96,151 bytes   93.897 KB
   *
   * Two palettes left the sheet and eight never entered it, so a twelfth
   * theme now costs the eleventh's bytes — which is nothing. See
   * `SHEET_THEMES` and `themeStyle` in src/lib/system-themes.ts.
   *
   * ── AND 132 BYTES WENT BACK ON, IN THE SAME BRANCH ──
   *
   * The settings control that chooses the decoration level, and the three
   * places the ambient layer is anchored, are ordinary markup and bring
   * ordinary utilities with them: 96,151 → 96,286 bytes.
   *
   * It is recorded rather than hidden, because that is the whole point of
   * this gate — growth here is meant to be DELIBERATE and written down,
   * not impossible. The branch's own arithmetic:
   *
   *     before the eight themes   98,430 bytes   96.123 KB
   *     palettes out of the sheet 96,151 bytes   93.897 KB   (−2,279)
   *     the decoration control    96,286 bytes   94.029 KB   (+135)
   *     ───────────────────────────────────────────────────
   *     net                                      −2.09 KB, with eight
   *                                              more themes in the product
   *
   * And the themes' own weight — eleven palettes, eleven card shapes, the
   * ambient CSS — is still none of it: all of that is written into the
   * document for the one theme that person chose.
   */
  /*
   * ⚠️ 94.04 and not 94.03: the measurement is 96,288 bytes, which is
   * 94.03125 KB — and `94.03` is BELOW it. The same two bytes read 96,286
   * on this machine, because the working tree is CRLF and the build on CI
   * is LF. The cap is stated above the measurement, never at a figure the
   * build has to round down to meet.
   */
  /*
   * 18/11 (R2a, the kit) — 94.04 → 94.09, THE FIRST OF THE TWO RISES THE
   * RESTRUCTURE PLAN ALLOWS (the second is the shell's, R4).
   *
   * What grew: the icon button states its WIDTH beside its height — the
   * phone's width and the two desk steps of it (32 and 40), utilities the
   * sheet had little or none of — and the large button's height now being
   * the phone's own. The card's paddings are steps already in the sheet.
   * Measured by a production
   * build (`NEXT_DIST_DIR=.next-verify`, Turbopack, both `.css` files):
   * 96,341 bytes = 94.083 KB, against the 96,288 recorded above (+53).
   * The cap is the measurement rounded UP to the next hundredth, 96,348
   * bytes — 7 bytes of room, for the CRLF/LF two-byte difference the note
   * above describes — and not a round figure the build has to meet.
   *
   * Nothing else was added to the sheet on purpose: the two new looks of
   * `Button` reuse the class lists of `outline` and `ghost`, and the tests
   * build their class names from pieces. After R4 this number only holds or
   * falls (R19 takes the old names out and the budget comes down to the
   * measurement).
   */
  /*
   * 18/11 (R4, the shell) — 94.09 → 94.70, THE SECOND AND LAST RISE.
   *
   * What grew: the menu paints from its OWN five colours now (the tagline,
   * the «AI», the dividers, the hover wash, the label on hover — see
   * `SYS_VARS`), so a dark menu on a light page never borrows a content
   * colour. That is ten custom properties in the sheet's two colour blocks
   * (the default and «تلقائي»'s light branch, 5 × 2, ~29 bytes each) and five
   * utilities that read them (~80 bytes each): 680 bytes counted in the built
   * sheet. Nothing else: the 14px words reuse `text-sm`, the 240px menu is
   * one value changed. (A first draft was 50 bytes heavier: a test COMMENT
   * named two bracketed width classes and Tailwind, which scans tests and
   * comments, wrote both as dead rules — reworded; the new tests name only classes the components already
   * use, and build every class they plant from pieces.)
   * Measured by a production build (`NEXT_DIST_DIR=.next-verify`, Turbopack,
   * both `.css` files): 96,967 bytes = 94.694 KB, against R2a's 96,341 (+626 net).
   * The cap is the measurement rounded UP to the next hundredth — 96,972
   * bytes, 5 bytes of room for the CRLF/LF difference — never a round figure.
   *
   * FROM NOW THIS NUMBER ONLY HOLDS OR FALLS. The restructure plan allowed
   * two rises (R2a and this one); both are spent.
   */
  /*
   * 19/11 (R19 — the ceilings come down): 94.70 → 91.99, MEASURED. By then every screen that had a rise had spent it and the
   * restructure had taken more out than it put in; the ceiling still stood at R4's figure, 2.7 KB above what the site weighs.
   * Measured by a production build in a worktree (`NEXT_TURBOPACK_ROOT=<the main checkout> NEXT_DIST_DIR=.next-verify`
   * `next build`, Turbopack, on osm/main 473ab6ac plus this change; the build compiles and writes its manifests, then stops at the
   * type-check step on a stale shared database client that is not this code, which does not touch the stylesheets): the two `.css`
   * files are 85,462 + 8,731 = 94,193 bytes = 91.985 KB. The cap is the measurement rounded UP to the next hundredth, 91.99 KB =
   * 94,197.76 bytes — CI's own «Payload budget» step reads 94,195 bytes (run 44471751451), so the room is about 2.8 bytes — and not a
   * round figure.
   * Never a rise: it only holds or falls from here.
   */
  const CSS_BUDGET_KB = 91.99;

  /**
   * The class every selector of the editor's own stylesheet starts with (`src/components/confirmation/rules-editor/shell/rules-editor.css`) — the deterministic way a built chunk is
   * recognised as the editor's. `the-editor-css-is-its-own-lazy-file.test.ts` pins, from the source, that nothing else in the app uses it.
   */
  const EDITOR_CSS_SENTINEL = /\.zre-[a-z]/;
  /** Any class selector in a built sheet: `.name` where the name starts with a letter (so `.5s` and `1.5rem` are not classes). */
  const CLASS_SELECTOR = /\.([A-Za-z_][\w-]*)/g;

  function measureCss(dir: string): { globalBytes: number; editor: { file: string; bytes: number; foreign: string[] }[] } {
    let globalBytes = 0;
    const editor: { file: string; bytes: number; foreign: string[] }[] = [];
    const walk = (d: string) => {
      for (const name of readdirSync(d)) {
        const p = join(d, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith('.css')) {
          const text = readFileSync(p, 'utf8');
          if (EDITOR_CSS_SENTINEL.test(text)) {
            // Class names outside the prefix — in a pure editor chunk there are none. (Values such as `.875rem` are not classes: a class name starts with a letter.)
            const foreign = [...new Set([...text.matchAll(CLASS_SELECTOR)].map((m) => m[1]).filter((c) => !c.startsWith('zre-')))];
            editor.push({ file: name, bytes: statSync(p).size, foreign });
          } else globalBytes += statSync(p).size;
        }
      }
    };
    walk(dir);
    return { globalBytes, editor };
  }

  /*
   * THE EDITOR'S OWN CAP (RE3a). Measured on a production build (Turbopack, `next build`, `NEXT_DIST_DIR=.next-verify`) of the shell as RE3a ships it: ONE chunk, 892 bytes, holding the
   * `zre-` classes of `rules-editor.css` and nothing else; the global stylesheets in the same build were 8,731 + 83,256 = 91,987 bytes = 89.831 KB, under 91.99 as before, and the
   * global cap was not touched. The editor's cap is the measurement plus ~15% headroom, rounded to 1.00 KB = 1,024 bytes (892 × 1.15 = 1,026). It is a cap of its own, not room taken
   * from the global one: the editor's later pieces (RE3c/d/e) grow THIS file and its cap is raised here, on purpose, with the measurement — the global budget above never moves.
   */
  /*
   * RE3p2 — the three drag orderings (`simple/order/**`) put their styles in this same file (every class `zre-ord-*`). Measured on a production build (Turbopack, `next build`,
   * `NEXT_DIST_DIR=.next-verify`, `REQUIRE_BUILD=1`): still ONE chunk, 3,658 bytes = 3.572 KB, nothing but `zre-` classes; the global stylesheets in the same build still pass the global cap.
   * The editor's cap is the measurement plus ~15% (3,658 × 1.15 = 4,207 bytes), rounded up to 4.11 KB = 4,208 bytes. The global `CSS_BUDGET_KB` above is NOT touched.
   */
  /*
   * RE3f — the engine's three read-side views (`simple/views/**`: «جدول اليوم» · «افحص موظفة» · «القاعدة بالمختصر») put their styles in this same file (every class `zre-v-*`). Measured on a
   * production build (Turbopack, `next build`, `NEXT_DIST_DIR=.next-verify`, `REQUIRE_BUILD=1`): still ONE chunk, 6,106 bytes = 5.963 KB, nothing but `zre-` classes; the global stylesheets in the
   * same build still pass the global cap. The editor's cap is the measurement plus ~15% (6,106 × 1.15 = 7,022 bytes), rounded up to 6.86 KB = 7,025 bytes. The global `CSS_BUDGET_KB` above is NOT touched.
   */
  /*
   * RE3c1 — the save bar, the waiting-change banner and «النسخ السابقة» (`simple/versions/**`) put their styles in this same file (every class `zre-save*` / `zre-banner` / `zre-version*`). Measured on a
   * production build (Turbopack, `next build`, `NEXT_DIST_DIR=.next-verify`, `REQUIRE_BUILD=1`) on top of RE3p2 and RE3f: still ONE chunk, 7,727 bytes = 7.546 KB (the three RE3c1 pieces are ~1.6 KB of it),
   * nothing but `zre-` classes. The editor's cap is the measurement plus ~15% (7,727 × 1.15 = 8,886 bytes), rounded up to 8.70 KB = 8,909 bytes. The global `CSS_BUDGET_KB` above is NOT touched.
   *
   * RE3d — the rule library and the assignments (`simple/library/**`, every class `zre-lib-*`) put their styles in this same file. Measured on a production build (`next build`, `NEXT_DIST_DIR=.next-verify`)
   * on top of everything above: still ONE `zre-` chunk, 11,240 bytes = 10.977 KB, nothing but `zre-` classes (the library is ~3.5 KB of it). The cap is the measurement plus ~15% (11,240 × 1.15 = 12,926 bytes),
   * rounded up to 12.65 KB = 12,954 bytes. `measureCss` already sums every `zre-` file, so it needed no change. The global `CSS_BUDGET_KB` above is NOT touched.
   *
   * RE4c — the pro canvas (`pro/**`: tool rail, weekly timeline, phone cards) puts its styles in this same file (every class `zre-pro*` / `zre-rail*` / `zre-cv*` / `zre-card*` / `zre-row*`). Measured on a production
   * build (Turbopack, `next build`, `NEXT_DIST_DIR=.next-verify`) on top of RE3c1 and RE3d (merged with main): still ONE chunk, 17,880 bytes = 17.461 KB, nothing but `zre-` classes (the canvas is ~7 KB of it). The editor's cap is the measurement plus ~15%
   * (17,880 × 1.15 = 20,562 bytes), rounded up to 20.08 KB = 20,562 bytes. The global `CSS_BUDGET_KB` above is NOT touched.
   */
  /*
   * RE4d — the docked panels of the pro editor (`pro/panels/**`, every class `zre-dock*` / `zre-panel*` / `zre-layer*` / `zre-prop*` / `zre-history*` / `zre-conflict*` / `zre-chip*`) put their styles in this same
   * file. Measured on a production build (Turbopack, `next build`, `NEXT_DIST_DIR=.next-verify`, `REQUIRE_BUILD=1`): on top of RE3d (main's 11,240 bytes): still ONE chunk, 17,561 bytes = 17.149 KB, nothing but `zre-` classes
   * The editor's cap is the measurement plus ~15% (17,561 × 1.15 = 20,195 bytes), rounded up to 19.73 KB = 20,204 bytes. The global `CSS_BUDGET_KB` above is NOT touched.
   */
  /*
   * RE3c2 — the rule builder (`simple/builder/**`, every class `zre-bld-*`) puts its styles in this same file. Measured on a production build (Turbopack, `next build`, `NEXT_DIST_DIR=.next-verify`,
   * `REQUIRE_BUILD=1`) on top of RE4d: still ONE chunk, 20,410 bytes = 19.932 KB (the builder is ~2.8 KB of it), nothing but `zre-` classes; the global stylesheets in the same build still pass the global
   * cap, untouched. New cap = measurement + ~15% (20,410 × 1.15 = 23,472 bytes), rounded up to 22.95 KB = 23,501 bytes. `measureCss` already sums every `zre-` file, so it needed no change.
   *
   * RE4c + RE4d merged — measured again on the merge of both (Turbopack, `next build`, `NEXT_DIST_DIR=.next-verify`): still ONE `zre-` chunk, 24,330 bytes = 23.760 KB, nothing but `zre-` classes. The cap is the
   * measurement plus ~15% (24,330 × 1.15 = 27,980 bytes), rounded up to 27.33 KB = 27,986 bytes — ONE constant for the whole editor. The global `CSS_BUDGET_KB` above is NOT touched.
   *
   * RE4c + RE4d + RE3c2 merged — measured on the merge of all three (Turbopack, `next build`, `NEXT_DIST_DIR=.next-verify`): still ONE `zre-` chunk, 27,179 bytes = 26.542 KB, nothing but `zre-` classes. The cap is the
   * measurement plus ~15% (27,179 × 1.15 = 31,256 bytes), rounded up to 30.53 KB = 31,263 bytes — the one constant of the whole editor. The global `CSS_BUDGET_KB` above is NOT touched.
   */
  /*
   * RE4e merged on top of all of the above — the minimap, heatmap, workspaces menu and zoom field (`zre-pm-*`, ~3.6 KB). Measured on the merge (Turbopack, `next build`, `NEXT_DIST_DIR=.next-verify`): still ONE `zre-`
   * chunk, 30,793 bytes = 30.07 KB, nothing but `zre-` classes. The cap is the measurement plus ~15% (30,793 × 1.15 = 35,412 bytes), rounded up to 34.59 KB = 35,420 bytes — the one constant of the whole editor.
   * The global `CSS_BUDGET_KB` above is NOT touched.
   */
  /*
   * RE5b — «الأداء» (`zre-p-*`, ~1.3 KB). Measured on the merge (Turbopack, `next build`): still ONE `zre-` chunk, 32,057 bytes = 31.31 KB, nothing but `zre-` classes. The cap is the measurement plus ~15%
   * (32,057 × 1.15 = 36,866 bytes), rounded up to 36.01 KB = 36,874 bytes — the one constant of the whole editor. The global `CSS_BUDGET_KB` above is NOT touched.
   */
  /*
   * RE4c2 — canvas editing (grips, ghost, drop line, refusal, task bar, block menu, phone sheet; every class `zre-cv-*` / `zre-tb*` / `zre-cm` / `zre-sheet`) puts its styles in this same file, as its own section at the end
   * of `rules-editor.css` (~3.0 KB source). Measured on a production build (Turbopack, `next build`, `NEXT_DIST_DIR=.next-verify`, `REQUIRE_BUILD=1`) on top of main as of this PR: still ONE `zre-` chunk,
   * 29,373 bytes = 28.685 KB on main-before-RE4e; merged with RE4e (above) it is 33,353 bytes = 32.57 KB, nothing but `zre-` classes. The cap is the merged measurement plus ~15% (33,353 × 1.15 = 38,356 bytes),
   * rounded up to 37.46 KB = 38,359 bytes — the one constant of the whole editor. The global `CSS_BUDGET_KB` above is NOT touched.
   *
   * RE4c2 merged with RE4e and RE5b — measured again (Turbopack, `next build`, `NEXT_DIST_DIR=.next-verify`): still ONE `zre-` chunk, 34,358 bytes = 33.55 KB. The cap is the measurement plus ~15% (34,358 × 1.15 = 39,512 bytes),
   * rounded up to 38.59 KB = 39,516 bytes — the one constant of the whole editor.
   */
  /*
   * RE5a2 («جرّب على أمس», `zre-dr-*`): measured on its merge — 35,644 bytes = 34.81 KB; cap 40.03 KB.
   *
   * RE4f — the pro editor as the page mounts it (the settings drawer, the menus row, the dock's width, conflict rows, the phone stack; every class `zre-drawer*` / `zre-pro-mount` / `zre-pro-menus`), merged with RE5a2.
   * Measured on the production build of the merge (Turbopack, `next build`, `NEXT_DIST_DIR=.next-verify`): still ONE `zre-` chunk, 36,611 bytes = 35.75 KB, nothing but `zre-` classes. The cap is the measurement plus
   * ~15% (36,611 × 1.15 = 42,103 bytes), rounded up to 41.12 KB = 42,107 bytes — the one constant of the whole editor. The global `CSS_BUDGET_KB` above is NOT touched.
   */
  /*
   * RE5c3 — «التحليل» (`zre-a-*`: the heatmap grid, the legend, the comparison, the experiment form and list; ~3 KB source). Measured on the production build (Turbopack, `next build`, `NEXT_DIST_DIR=.next-verify`,
   * `REQUIRE_BUILD=1`) on top of main with RE4f and RE5c2: still ONE `zre-` chunk, 39,365 bytes = 38.44 KB, nothing but `zre-` classes. The cap is the measurement plus ~15% (39,365 × 1.15 = 45,270 bytes), rounded up
   * to 44.21 KB = 45,271 bytes — the one constant of the whole editor. The global `CSS_BUDGET_KB` above is NOT touched.
   */
  /*
   * FIX-E4 — the one-off and the schedule chips (`zre-bld-oneoff`, `zre-prop-oneoff-buttons`, `zre-lib-badge`; ~430 bytes source). Measured on the production build (Turbopack, `next build`, `NEXT_DIST_DIR=.next-verify`,
   * `REQUIRE_BUILD=1`): still ONE `zre-` chunk, 39,661 bytes = 38.73 KB, nothing but `zre-` classes. The cap is the measurement plus ~15% (39,661 × 1.15 = 45,610 bytes), rounded up to 44.55 KB = 45,619 bytes —
   * the one constant of the whole editor. The global `CSS_BUDGET_KB` above is NOT touched (the global stylesheets of the same build still pass it).
   */
  const EDITOR_CSS_BUDGET_KB = 44.55;

  it(`keeps the first-load stylesheet at or under ${CSS_BUDGET_KB} KB`, () => {
    /*
     * MEASURED WHEREVER THE BUILD WAS WRITTEN.
     *
     * This read `.next/static` outright, and `next dev` writes there too —
     * so running the suite beside a dev server measured the DEV sheet and
     * reported it as the production one. `next.config.ts` exists partly
     * for this: `NEXT_DIST_DIR` builds elsewhere precisely so these
     * budgets can be measured without stopping the server somebody is
     * working against. Honouring it here is what makes that possible.
     *
     * CI sets nothing, so it reads `.next` exactly as before.
     */
    const dir = join(process.cwd(), process.env.NEXT_DIST_DIR || '.next', 'static');
    /*
     * WHY THE FLAG IS CHECKED AND NOT JUST THE DIRECTORY.
     *
     * `existsSync` alone cannot tell «no build here, that is fine» from
     * «the build step did not produce one, which is the thing to shout
     * about». The caller knows which it is, and says so.
     */
    const required = process.env.REQUIRE_BUILD === '1';
    if (!existsSync(dir)) {
      if (required) {
        throw new Error(
          'لا يوجد بناءٌ لقياسِه: مجلّد `.next/static` غائب و`REQUIRE_BUILD=1` مطلوبٌ هنا. ' +
            'هذه الخطوة تَجري بعدَ «Build» في ci.yml عن قصد: إن لم يُنتِجِ البناءُ ' +
            'شيئاً فالسقفُ لم يُقَس — وحارسٌ صامتٌ لأنّه لم يَقِس لا يُفرَّقُ عن حارسٍ نجح.'
        );
      }
      return; // a local run with no build: nothing to measure, and that is fine
    }
    /*
     * THE EDITOR'S CHUNK IS NOT PART OF THIS NUMBER (RE3a, owner's decision Q1). `rules-editor.css` is a route-scoped, lazily loaded file whose every class starts with `zre-`
     * (`EDITOR_CSS_SENTINEL`): a chunk of the build that has such a class is the editor's and is measured by its own budget below; everything else is the global stylesheet,
     * held by the cap that has never risen. The partition is only sound when the editor's chunk holds NOTHING but its own classes — so that is asserted too: if the bundler ever
     * merged the editor's styles into another file the sentinel would hide global bytes from this budget, and the test fails instead of letting them through.
     */
    const { globalBytes: bytes } = measureCss(dir);

    /*
     * PRINTED, NOT ONLY ASSERTED.
     *
     * A ratchet is a number somebody has to move on purpose one day. The
     * log line is how they learn how much room is left WITHOUT breaking
     * the build first — and how the four-and-a-half-byte overshoot that
     * started all this would have been visible the day it landed.
     */
    const kb = bytes / 1024;
    console.log(
      `[payload] أوراقُ الأنماطِ في أوّلِ تحميل: ${kb.toFixed(3)} ك.ب ` +
        `(${bytes} بايت) — السقف ${CSS_BUDGET_KB} ك.ب، المتبقّي ${(CSS_BUDGET_KB - kb).toFixed(3)} ك.ب`
    );

    expect(
      kb,
      `ورقةُ الأنماط كبرت — السقف ${CSS_BUDGET_KB} ك.ب وهو مقياسٌ لا رقمٌ مستدير. ` +
        'اقرأ التعليق أعلاه: الطريقُ للنزول هو فصلُ لوحاتِ الألوانِ غيرِ المختارة.'
    ).toBeLessThanOrEqual(CSS_BUDGET_KB);
  });

  it(`keeps the editor's own lazy stylesheet at or under ${EDITOR_CSS_BUDGET_KB} KB, measured on its own — and it is nothing but the editor's`, () => {
    const dir = join(process.cwd(), process.env.NEXT_DIST_DIR || '.next', 'static');
    const required = process.env.REQUIRE_BUILD === '1';
    if (!existsSync(dir)) {
      if (required) throw new Error('لا يوجد بناءٌ لقياسِه: مجلّد `.next/static` غائب و`REQUIRE_BUILD=1` مطلوبٌ هنا — ميزانية أنماط المحرر لم تُقَس.');
      return;
    }
    const { editor } = measureCss(dir);
    // The editor is a shipped feature: a build with no `zre-` chunk means the sheet was dropped, renamed or merged away, and then NOTHING is measured by either budget the way it was meant to be.
    expect(editor.length, 'لا توجد ورقةُ أنماطٍ للمحرر في البناء (بادئة zre-)').toBeGreaterThanOrEqual(1);
    for (const e of editor) {
      expect(e.foreign, `ورقةُ المحرر ${e.file} فيها أصناف ليست منها — اندمجت مع غيرها فصار قياس الميزانيتين غير صادق`).toEqual([]);
    }
    const bytes = editor.reduce((n, e) => n + e.bytes, 0);
    const kb = bytes / 1024;
    console.log(`[payload] ورقةُ أنماط المحرر (lazy، على /confirmation/rules فقط): ${kb.toFixed(3)} ك.ب (${bytes} بايت) في ${editor.length} ملف — السقف ${EDITOR_CSS_BUDGET_KB} ك.ب، المتبقّي ${(EDITOR_CSS_BUDGET_KB - kb).toFixed(3)} ك.ب`);
    expect(kb, `ورقةُ أنماط المحرر كبرت — سقفُها ${EDITOR_CSS_BUDGET_KB} ك.ب وهو سقفٌ مستقلّ: ارفعه هنا عن قصد مع القياس، ولا تَمَسّ سقفَ الأنماط العام.`).toBeLessThanOrEqual(EDITOR_CSS_BUDGET_KB);
  });
});
