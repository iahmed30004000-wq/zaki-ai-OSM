import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { join, relative, sep } from 'node:path';

/**
 * المرحلة ٥ — «التبعيات والمكوّنات والمسارات غير المستخدمة، مع إثباتٍ أنها
 * غير مستخدمة».
 *
 * THE EMPHASIS IS THE WHOLE THING: «with proof they are unused».
 *
 * A list of guesses about dead code is worse than no list, because the next
 * person deletes from it. So this file does not hold a verdict — it holds a
 * METHOD, and the same closed partition `every-money-writer-is-known` uses:
 * sweep broadly, force every item onto one of two sides, machine-check the
 * side that can be checked, and make a PERSON write the reason on the side
 * that cannot. A name that falls off both sides fails the suite.
 *
 * WHY THE HUMAN SIDE EXISTS AT ALL, SAID PLAINLY.
 *
 * Three kinds of use cannot be seen by reading import statements, and each
 * one has burned a sweep like this before:
 *
 *   1. A package nothing imports and everything needs — a peer dependency
 *      (`vite` under vitest, `@testing-library/dom` under its react
 *      binding), a CLI invoked by a line in `package.json` or by
 *      `docker-entrypoint.sh`, a name resolved from a STRING
 *      (`@tailwindcss/postcss` in postcss.config.mjs, `@import
 *      "tailwindcss"` in globals.css), or a `@types/*` whose consumer
 *      imports no symbol from it.
 *
 *   2. A URL assembled rather than written. `/api/geo/stores/${id}/${kind}`
 *      reaches `.../logo` and `.../favicon`; `${orderEndpoint}/${n}/add-product`
 *      reaches a public landing route; `'/api/public/store-logo/'` is a
 *      constant with the rest concatenated on. No regular expression over
 *      the source sees the path these produce, so the route LOOKS dead and
 *      is live.
 *
 *   3. A caller that is not in this repository at all — the uptime monitor
 *      on `/api/health`, a `<script src>` inside HTML a seller uploaded.
 *
 * And the mirror of the same partition catches the opposite, rarer defect:
 * a package the tree IMPORTS and `package.json` never declares. `dotenv`
 * was exactly that — `scripts/worker.ts` imports it, the production
 * entrypoint runs that worker with `tsx`, and the only thing putting it in
 * `node_modules` was `@prisma/config → c12`. It worked until a dedupe.
 *
 * WHAT THIS FILE DOES NOT DO: it deletes nothing and it is not allowed to.
 * Routes and components on the «no caller found» side are REPORTED, with
 * the reason a person gave for leaving them, because «nothing calls it» and
 * «it should not exist» are different sentences and only the owner of the
 * product may say the second one.
 */

const ROOT = process.cwd();
const rel = (p: string) => relative(ROOT, p).split(sep).join('/');

/* ──────────────────────────── the sweep ──────────────────────────── */

const SWEPT_DIRS = ['src', 'scripts', 'prisma', 'packages/zaki-ui/scripts'];
const SWEPT_FILES = ['next.config.ts', 'eslint.config.mjs', 'postcss.config.mjs', 'vitest.config.ts'];

function filesUnder(dir: string): string[] {
  const out: string[] = [];
  let names: string[];
  try { names = readdirSync(dir); } catch { return out; }
  for (const name of names) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...filesUnder(p));
    else if (/\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/.test(p)) out.push(p);
  }
  return out;
}

const SWEPT = [
  ...SWEPT_DIRS.flatMap((d) => filesUnder(join(ROOT, ...d.split('/')))),
  ...SWEPT_FILES.map((f) => join(ROOT, f)).filter((f) => { try { return statSync(f).isFile(); } catch { return false; } }),
];

const isTest = (p: string) => /\.test\.(ts|tsx)$/.test(p);

/**
 * COMMENTS ARE NOT CALLS, AND THIS COST A FALSE NEGATIVE ALREADY.
 *
 * `OrderDetailModal.tsx` carries the sentence «`/api/orders/[id]/call-logs`
 * lived here and NOTHING RENDERED ANY OF IT». An earlier version of this
 * sweep read that comment as a caller and declared the route reached — the
 * one route whose own epitaph was written in the file that stopped calling
 * it. Comments are stripped before anything is matched.
 */
const LINE_COMMENT = new RegExp('(^|[^:"\'`\\\\])//[^\\n]*', 'g');
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(LINE_COMMENT, '$1');

const TEXT = new Map<string, string>(SWEPT.map((p) => [rel(p), stripComments(readFileSync(p, 'utf8'))]));
const PROD_TEXT = [...TEXT].filter(([n]) => !isTest(n));

/* ═══════════════════ 1 · DEPENDENCIES ═══════════════════ */

const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
};
const DECLARED = [...Object.keys(pkg.dependencies), ...Object.keys(pkg.devDependencies)];

const BARE_SPEC = [
  /\bfrom\s*['"]([^'"\n]+)['"]/g,
  /\bimport\s*['"]([^'"\n]+)['"]/g,
  /\brequire\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g,
  /\bimport\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g,
];
/** `@scope/name` or `name` — never a relative path, an alias or a sentence. */
const PACKAGE_NAME = /^(?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(?:\/[\w./-]*)?$/i;

/** package name -> the swept files that import it. */
const IMPORTED_BY = new Map<string, string[]>();
for (const [name, src] of TEXT) {
  for (const re of BARE_SPEC) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) {
      const spec = m[1];
      if (/^[.@/]/.test(spec) && !spec.startsWith('@') ) continue;   // ./x  ../x  /x
      if (spec.startsWith('@/') || spec.startsWith('node:')) continue; // the alias, and a flagged builtin
      if (!PACKAGE_NAME.test(spec)) continue;
      const p = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
      if (builtinModules.includes(p)) continue;
      const list = IMPORTED_BY.get(p) ?? [];
      if (!list.includes(name)) list.push(name);
      IMPORTED_BY.set(p, list);
    }
  }
}

/**
 * DECLARED, IMPORTED BY NOTHING, AND STILL REQUIRED — each with the reason,
 * because «nothing imports it» is exactly what was true of `vite` on the
 * afternoon somebody nearly removed it and took the whole test suite with it.
 */
const KEPT_WITHOUT_AN_IMPORT: Record<string, string> = {
  '@tailwindcss/postcss': 'يُسمَّى نصّاً في postcss.config.mjs — لا يستورده ملف',
  '@testing-library/dom': 'peer لـ@testing-library/react و user-event معاً، وليس تبعيةً لأيٍّ منهما',
  '@types/node': 'في tsconfig.types، وpeer لـvitest — تعريفاتٌ لا رموز',
  '@types/qrcode': 'qrcode لا يشحن تعريفاته، فبدونه tsc يرفض waybill.ts و2fa/start',
  '@types/react': 'في tsconfig.types، وpeer لـ@testing-library/react',
  '@types/react-dom': 'في tsconfig.types، وpeer لـ@testing-library/react',
  jsdom: 'peer لـvitest، وبيئةُ كلِّ اختبارِ مكوّنٍ يُسمّى نصّاً بـenvironment: jsdom',
  prisma: 'أداةُ سطرِ أوامر: prisma generate وmigrate deploy في docker-entrypoint.sh',
  /*
   * The reason here is written with Arabic quotation marks on purpose. With
   * straight ones it read `@import "tailwindcss"`, and the sweep's own
   * bare-specifier pattern matched this very line — the file declared
   * `tailwindcss` imported by itself and then failed its own staleness
   * check. A guard that can be satisfied by its own prose is not a guard.
   */
  tailwindcss: 'يُستورَد من CSS: السطر @import «tailwindcss» في globals.css',
  tsx: 'يشغّل scripts/worker.ts في الإنتاج من docker-entrypoint.sh، وseed وworker في package.json',
  vite: 'peerDependency لـvitest (^6|^7|^8) وليس تبعيةً له؛ حذفه يُسقط كلَّ الاختبارات',
};

describe('كلُّ تبعيةٍ معلَنة إمّا تُستورَد أو يُقال لماذا تبقى بلا استيراد', () => {
  it('sweeps a real tree, not an empty one', () => {
    expect(SWEPT.length).toBeGreaterThanOrEqual(1200);
    expect(DECLARED.length).toBeGreaterThanOrEqual(25);
  });

  it('and not one declared package is unaccounted for', () => {
    const orphans = DECLARED.filter((d) => !IMPORTED_BY.has(d) && !(d in KEPT_WITHOUT_AN_IMPORT));
    expect(
      orphans,
      `تبعيةٌ لا يستوردها شيء ولم يُقَل لماذا تبقى — إمّا أن تُحذَف أو أن يُكتَب سببُ بقائها:\n${orphans.join('\n')}`
    ).toEqual([]);
  });

  it('and the reasoning side has not gone stale by keeping a name the tree now imports', () => {
    // A reason that is no longer true is a reason nobody is reading.
    const stale = Object.keys(KEPT_WITHOUT_AN_IMPORT).filter((d) => IMPORTED_BY.has(d));
    expect(stale, `اسمٌ قيل إنه بلا استيراد، والشجرةُ تستورده الآن:\n${stale.join('\n')}`).toEqual([]);
  });

  it('and does not name a package package.json no longer declares', () => {
    const ghosts = Object.keys(KEPT_WITHOUT_AN_IMPORT).filter((d) => !DECLARED.includes(d));
    expect(ghosts, `اسمٌ في قائمة الأسباب غير معلَنٍ في package.json:\n${ghosts.join('\n')}`).toEqual([]);
  });

  it('and every reason is a sentence a reviewer can check, not a shrug', () => {
    for (const [name, why] of Object.entries(KEPT_WITHOUT_AN_IMPORT)) {
      expect([...why].length, `${name}: السبب أقصر من أن يُراجَع`).toBeGreaterThan(20);
    }
  });

  /**
   * THE MIRROR — and it is the half that fails in production rather than in
   * a build. `dotenv` passed every check above by being imported; what it
   * failed was being DECLARED, and a package only in the tree because
   * something else happens to depend on it is one dedupe away from gone.
   */
  it('and every package the tree imports is declared, not merely present', () => {
    const undeclared = [...IMPORTED_BY.keys()]
      .filter((p) => !DECLARED.includes(p))
      .map((p) => `${p}  <-  ${IMPORTED_BY.get(p)!.slice(0, 3).join(', ')}`);
    expect(
      undeclared,
      `حزمةٌ تُستورَد ولا تُعلَن — موجودةٌ لأنَّ غيرها يعتمد عليها فقط:\n${undeclared.join('\n')}`
    ).toEqual([]);
  });
});

/* ═══════════════════ 2 · COMPONENTS ═══════════════════ */

const COMPONENTS = SWEPT.filter((p) => !isTest(p) && rel(p).startsWith('src/components/') && p.endsWith('.tsx'));

/** Does any file other than itself write `<Name …>`? */
const renderedByProd = (name: string, self: string) => {
  const tag = new RegExp('<' + name + '[\\s/>]');
  return PROD_TEXT.some(([n, s]) => n !== self && tag.test(s));
};

/** Every exported symbol that looks like a component — `Foo`, never `FOO_BAR`. */
function exportedComponents(src: string): string[] {
  const names = new Set<string>();
  for (const re of [/export\s+(?:default\s+)?function\s+([A-Z][a-z]\w*)/g, /export\s+const\s+([A-Z][a-z]\w*)/g]) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) names.add(m[1]);
  }
  return [...names];
}

/**
 * BUILT, TESTED, AND RENDERED BY NOTHING — reported, never deleted.
 *
 * Each of these is a finished piece of work that no screen reaches. That is
 * a product decision (wire it up, or drop it), and this file is not allowed
 * to make it. What it IS allowed to do is stop the number growing quietly.
 */
const RENDERED_BY_NOTHING: Record<string, string> = {
  /*
   * `Skeleton` CAME OFF THIS LIST BY STOPPING BEING AN EXPORT.
   *
   * Its entry read «the single bar: SkeletonRows uses it inside its own
   * file, and nobody calls it from outside» — which is a description of a
   * needless `export`, not of unused code. The keyword is gone and the
   * function is module-private, so there is nothing left to classify.
   */
  /*
   * AND `ProductSkeleton` STAYS, after being deleted and put back.
   *
   * Its entry read «an export its own file does not even use», and on
   * that reading I removed it — then two guards in `shop-budget.test.ts`
   * failed. One of them pins, in writing, that this file holds **two**
   * skeletons and that each carries `aria-busy`; the other requires the
   * `.sf-product` container so the product page's placeholder lays out
   * where the real page does.
   *
   * «Nothing imports it» is not «nothing depends on it». It is a built
   * loading state for the product page, already held to the layout rules,
   * waiting for the route that renders it — and the entry now says that
   * instead of implying it is spare.
   */
  'src/components/storefront/ShopSkeleton.tsx:ProductSkeleton':
    'هيكلُ تحميلِ صفحةِ المنتج — مبنيٌّ ومحروسٌ في shop-budget (وجودُه و aria-busy و sf-product)، ولا مسارَ يرسمه بعد',
  'src/components/confirmation/rules-editor/simple/performance/RulePerformanceBadge.tsx:RulePerformanceBadge': 'شارة «الأداء» لمكتبة القواعد — مبنية ومختبرة، وبتتوصّل بالمكتبة بدمج لاحق (RE5b ما بتعدّل simple/library)',

  /*
   * `MissionCardView` IS RENDERED BY ITS OWN FILE — and that is the point.
   *
   * `MissionCard` chooses the mission (with `useMayOpen`, so it needs a
   * session) and `WorkToday` renders it; the view half is exported so a test
   * can draw a card with a mission already in hand, without faking a session.
   * It is not dead code waiting for a route; it is the seam the test uses.
   */
  'src/components/dashboard/MissionCard.tsx:MissionCardView':
    'النصف المرسوم من بطاقة «مهمّتك الجاية» — يُصدَّر ليصيّره اختبارُها بمهمّة جاهزة بلا جلسة؛ `MissionCard` نفسها هي ما تستخدمه الشاشة.',

  /*
   * Same shape as `MissionCardView`: rendered by its own file (the «إضافة استثناء» dialog of UserDetailScreen), and
   * exported so its test can draw the list with a role already in hand, without faking the whole user page.
   */
  /*
   * `CourierReason` («سبب الشركة») CAME OFF THIS LIST (13/11): it moved into its own file, and the follow-up screen's
   * «فيه فرق» dialog renders it from there as well as the matching screen — so it is rendered by another file, and
   * an entry that said «only its own file draws it» was exactly what this test calls stale.
   */
  // `PageShell` LEFT this list on 18/11: «قواعد مركز التأكيد» (`ConfirmationRulesScreen`, C1) is the first screen that renders it.

  'src/components/screens/UserDetailScreen.tsx:PermissionPicker':
    'قائمة الصلاحيات بنافذة «إضافة استثناء» — ترسمها شاشة المستخدم نفسها، وتُصدَّر ليرسمها اختبارُها بدور جاهز بلا صفحة كاملة.',

  /*
   * THE KIT'S THREE NEW CONTROLS (R2b, 18/11) — built and tested, rendered by no screen yet.
   *
   * The restructure moves every hand-written tick box, on/off toggle and compressed option pair onto these in the
   * requests after R2 (the screens are not touched in the PR that adds them). Each line leaves this list in the PR
   * that first renders its component; the «stale» test below fails the day one is rendered and still named here.
   *
   * 18/11 (R17a): `Checkbox` LEFT the list — «تذكرني» on the login page and «لا تطلب الرمز على هذا الجهاز» on the
   * second step are the first screens that draw it. The old line said «no screen draws it yet»; that is no longer true.
   *
   * 18/11 (R15b): `Switch` LEFT the list — «البلد مفعّل» and «السماح بالمخزون السالب» on «البلدان والمتاجر» are the first
   * screen that draws it. The old line said «no screen draws it yet»; that is no longer true.
   */
  // `Segmented` LEFT this list on 18/11 (R10e): «صندوق الواتساب» draws it for «مفتوحة / مغلقة».
  // 18/11 (R12a): `Segmented` left this list — «مصدر المنتج» in the new-product form of ProductsScreen draws it too.

  /*
   * R2a (18/11) — THE TWO COMPONENTS THE KIT GAINED AND NO SCREEN DRAWS YET.
   *
   * The restructure moves the screens onto the kit one screen per pull
   * request, by hand. These two are added first, with their own tests
   * (IconButton.test.tsx, Card.kit.test.tsx), and each entry leaves this
   * list in the pull request that first renders it — not before, and never
   * by adding it to another list.
   *
   * 18/11 (R17b): `IconButton` left — the assistant's bubble and the search palette, both in the shell
   * layout, are the first to render it.
   *
   * 18/11 (R10d): `StatTile` left — «العملاء» (`CustomersScreen`) draws its five figures of the book with it.
   */

};

describe('كلُّ مكوّنٍ إمّا تعرضه شاشة أو يُقال إنه بُني ولم يُوصَل', () => {
  it('sweeps every component file, not a handful', () => {
    expect(COMPONENTS.length).toBeGreaterThanOrEqual(180);
  });

  it('and every component file is imported by something that is not a test', () => {
    /*
     * FILE level, which is the level at which a file is dead. A file nothing
     * imports cannot render; a file only its own test imports renders only
     * in that test, which is the shape `SavedViews.tsx` has.
     */
    const unimported = COMPONENTS.map(rel).filter((f) => {
      const base = f.replace(/\.tsx$/, '');
      const alias = '@/' + base.replace(/^src\//, '');
      const leaf = base.split('/').pop()!;
      return !PROD_TEXT.some(([n, s]) =>
        n !== f && (s.includes(`'${alias}'`) || s.includes(`"${alias}"`) || new RegExp(`['"][.][\\w./-]*/${leaf}['"]`).test(s))
      );
    });
    const unclassified = unimported.filter(
      (f) => !Object.keys(RENDERED_BY_NOTHING).some((k) => k.startsWith(f + ':'))
    );
    expect(
      unclassified,
      `ملفُّ مكوّنٍ لا يستورده شيءٌ خارج الاختبارات ولم يُصنَّف:\n${unclassified.join('\n')}`
    ).toEqual([]);
  });

  it('and every exported component is rendered somewhere, or named as unwired', () => {
    const dead: string[] = [];
    for (const f of COMPONENTS) {
      const src = TEXT.get(rel(f))!;
      for (const name of exportedComponents(src)) {
        const key = `${rel(f)}:${name}`;
        if (!renderedByProd(name, rel(f)) && !(key in RENDERED_BY_NOTHING)) dead.push(key);
      }
    }
    expect(dead, `مكوّنٌ مُصدَّرٌ لا يرسمه شيء ولم يُصنَّف:\n${dead.join('\n')}`).toEqual([]);
  });

  it('and the unwired list has not gone stale by naming something now rendered', () => {
    const stale = Object.keys(RENDERED_BY_NOTHING).filter((key) => {
      const [file, name] = key.split(':');
      return renderedByProd(name, file);
    });
    expect(stale, `اسمٌ قيل إنه غيرُ موصولٍ وقد صار يُرسَم:\n${stale.join('\n')}`).toEqual([]);
  });

  it('and every reason on the unwired side is a sentence', () => {
    for (const [key, why] of Object.entries(RENDERED_BY_NOTHING)) {
      expect([...why].length, `${key}: السبب أقصر من أن يُراجَع`).toBeGreaterThan(20);
    }
  });
});

/* ═══════════════════ 3 · PAGES AND ROUTES ═══════════════════ */

/**
 * A route's own folder spells its URL, with `[param]` where a value goes and
 * a `(group)` that spells nothing. The matcher therefore allows, in a
 * parameter's place, either a template hole `${…}` or one plain segment —
 * which is how `/api/orders/${order.id}/notes` is recognised as reaching
 * `/api/orders/[id]/notes`.
 */
const SLOT = '(?:\\$\\{[^}]*\\}|[\\w.%:-]+)';
const escapeLiteral = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, (c) => '\\' + c);
const pathPattern = (p: string) =>
  new RegExp('/' + p.split('/').filter(Boolean).map((s) => (s.startsWith('[') ? SLOT : escapeLiteral(s))).join('/') + '(?![\\w-])');

const urlFromFile = (p: string, leaf: string) => {
  const u = rel(p).replace(/^src\/app/, '').replace(new RegExp(`/${leaf}$`), '')
    .split('/').filter((s) => !/^\(.*\)$/.test(s)).join('/');
  return u === '' ? '/' : u;
};

const namedByProd = (url: string, self: string) => {
  const re = pathPattern(url);
  return PROD_TEXT.some(([n, s]) => n !== self && re.test(s));
};

const PAGES = SWEPT.filter((p) => !isTest(p) && /[\\/]page\.tsx$/.test(p) && rel(p).startsWith('src/app/'));
const API_ROUTES = SWEPT.filter((p) => !isTest(p) && /[\\/]route\.ts$/.test(p) && rel(p).startsWith('src/app/api/'));

const NAV_SOURCE = readFileSync(join(ROOT, 'src/lib/route-registry.ts'), 'utf8');

/**
 * ROUTES NO FILE IN THIS REPOSITORY CALLS — and the two reasons are not the
 * same reason, so they are not in the same list.
 *
 * REACHED, BY A PATH THIS SWEEP CANNOT SEE. The caller builds the URL
 * instead of writing it, or the caller is not in this repository. These are
 * live and must not be touched; they are here because the only honest thing
 * a blind method can do is name what it is blind to.
 */
const REACHED_BUT_UNSEEN: Record<string, string> = {
  '/api/webhooks/pages/leads': 'يستدعيه نظامُ الصفحات (pages.zakiai.io) من خارج المستودع بطلبٍ موقَّعٍ بـPAGES_WEBHOOK_SECRET — لا ملفَّ مصدرٍ هنا يسمّيه (الخطوة E1)',
  '/api/health': 'يستدعيه مراقبُ التشغيل وHEALTHCHECK في Dockerfile — لا ملفَّ مصدرٍ يسمّيه',
  '/api/health/live': 'HEALTHCHECK في Dockerfile يسأله: هل العمليةُ حيّة؟ بلا قاعدةٍ ولا عامل',
  '/api/health/worker': 'نفسُ الباب: نبضُ العاملِ يُقرأ من خارج المستودع لا من داخله',
  '/api/admin/pulse': 'نبضُ الخادم: يفتحه المالكُ بنفسه في المتصفح (آخرُ توقّفاتِ الخادم وذاكرتُه) — لا شاشةَ له ولا ملفَّ يسمّيه بالقصد',
  '/api/geo/stores/[id]/favicon': 'StoreBrandField يبني `/api/geo/stores/${storeId}/${kind}` والمقطعُ الأخير محسوب',
  '/api/geo/stores/[id]/logo': 'StoreBrandField يبني `/api/geo/stores/${storeId}/${kind}` والمقطعُ الأخير محسوب',
  '/api/whatsapp/connection/reconnect': 'WhatsAppSettingsScreen يبني `/api/whatsapp/connection/${kind}` بمقطعٍ محسوب',
  '/api/whatsapp/connection/test': 'WhatsAppSettingsScreen يبني `/api/whatsapp/connection/${kind}` بمقطعٍ محسوب',
  '/api/dev-fonts/[file]': 'blocks/styles.ts يكتبه داخل @font-face: `/api/dev-fonts/${stem}-${w}.woff2` — فتحتان في مقطع',
  '/api/store-fonts/[store]/[file]': 'load-store-fonts.ts يبنيه من مفتاحِ الخطِّ ووزنِه وصيغتِه في مقطعٍ واحد',
  '/api/public/store-logo/[storeId]/[file]': 'store-logo.ts يحفظ البادئة ثابتاً STORE_LOGO_PREFIX ويلحق الباقي',
  /*
   * `/api/public/landing-pages/[slug]/meta` was listed here, on the grounds
   * that only the generated `form.js` reaches it by string concatenation.
   * It came off the list because this sweep reads `scripts/` as well, and
   * `scripts/golden-path.ts` fetches it by its literal path as its
   * is-the-server-up probe. A caller is a caller.
   */
  '/api/public/landing-pages/[slug]/orders/[orderNumber]/add-product':
    'OrderForm يبنيه من ${orderEndpoint} وهو متغيّر، فلا تظهر البادئةُ في أيِّ نصّ',
  '/api/public/landing-pages/[slug]/media/[file]': 'صفحةُ الهبوطِ المرفوعةُ تحمل الرابطَ في HTMLها المخزَّن في القاعدة، لا في المصدر',
  '/api/settings/launch-flags': 'لا شاشةَ له بالقصد — توثيقُه يقول إنه نصفُ القرارِ الذي يجعل حالةَ الرايةِ مكتوبةً بصلاحيةٍ وسجلٍّ',
  /*
   * ── O7: THE FIVE DOORS WHOSE CALLER IS ANOTHER REPOSITORY ──
   *
   * `/api/v1/**` exists so that a program outside this building can reach
   * us. Its caller is `MKory18/AIresponse` → `src/modules/oms/client.ts`,
   * which this sweep cannot see and never will — that is the whole point of
   * the door. They are the clearest possible case of «reached by a path
   * this sweep is blind to», and the only honest thing a blind method can
   * do is say so.
   */
  '/api/v1/products': 'نظامُ الردود (MKory18/AIresponse) يقرأ الكتالوجَ منه بتوكن — المستدعي في مستودعٍ آخر',
  '/api/v1/customers/lookup': 'نظامُ الردود يسأل عن رقمٍ قبل أن يوعِدَ بتسليم — المستدعي خارجَ هذا المستودع',
  '/api/v1/orders': 'بابُ ترحيلِ الطلبِ من نظامِ الردود — لا ملفَّ هنا يستدعيه، وهذا هو الغرضُ منه',
  '/api/v1/orders/[id]': 'نظامُ الردود يتابع حالةَ الطلبِ الذي رحّله — المستدعي في مستودعٍ آخر',
  '/api/v1/orders/[id]/notes': 'نظامُ الردود يكتب ما عرفه من المحادثةِ على الطلب — المستدعي في مستودعٍ آخر',
  '/api/v1/orders/[id]/amend': 'نظامُ الردود يعدِّل الطلبَ الذي رحّله حين يغيّر الزبونُ رقمَه أو عنوانَه أو كميتَه بالمحادثة — المستدعي في مستودعٍ آخر',
  '/api/v1/orders/[id]/cancel': 'نظامُ الردود يُلغي الطلبَ الذي رحّله حين يتراجع الزبونُ بالمحادثة — المستدعي في مستودعٍ آخر',
  '/api/v1/orders/attribution': 'الميديا باير (zaki-mediabuyer → src/adapters/oms.ts) يقرأ مصدرَ الطلباتِ وحالتَها كلَّ ساعة بتوكن — المستدعي في مستودعٍ آخر',
  '/api/v1/notify': 'الميديا باير (zaki-mediabuyer) يطلب من بوت الـOMS إرسالَ رسالةِ تيليجرام للمالك — المستدعي في مستودعٍ آخر',
  '/api/v1/command/snapshot': 'مركز القيادة (Zaki Command) يقرأ لقطةَ الأرقام المجمَّعة بتوكنٍ بصلاحية command.read — المستدعي في نظامٍ آخر',
  '/api/v1/erp/registry': 'الإدارة العامة (zaki-erp) تقرأ إعدادات النظام (متاجر ومخازن ومنتجات) بتوكنٍ بصلاحية erp.read — المستدعي في مستودعٍ آخر',
  '/api/v1/erp/events': 'الإدارة العامة (zaki-erp) تسحب أحداث صندوق الصادر بتوكنٍ بصلاحية erp.read — المستدعي في مستودعٍ آخر',
  '/api/v1/erp/stock/apply': 'الإدارة العامة (zaki-erp) تكتب عمليات المخزون (استلام/صرف/تصحيح) بتوكنٍ بصلاحية erp.write — المستدعي في مستودعٍ آخر',
  '/api/v1/erp/mirror': 'الإدارة العامة (zaki-erp) تكتب الدول والمخازن والمحافظ وأنواع المصاريف بتوكنٍ بصلاحية erp.write — المستدعي في مستودعٍ آخر',
  '/api/v1/erp/warehouse-links': 'الإدارة العامة (zaki-erp) تكتب مخازن كل متجر وأولويتها بتوكنٍ بصلاحية erp.write — المستدعي في مستودعٍ آخر',
  '/api/v1/erp/product-links': 'الإدارة العامة (zaki-erp) تكتب ربط المنتجات وأنواعها بأصنافها بتوكنٍ بصلاحية erp.write — المستدعي في مستودعٍ آخر',
  '/api/v1/erp/reference-costs': 'الإدارة العامة (zaki-erp) تكتب تكلفة المنتج الثابتة بتوكنٍ بصلاحية erp.write — المستدعي في مستودعٍ آخر',
  '/api/v1/erp/counters': 'الإدارة العامة (zaki-erp) تقرأ عدّادات المخزون بتوكنٍ بصلاحية erp.read (فاضية لحد ما ينكتب أول صف: S25/S26) — المستدعي في مستودعٍ آخر',
  '/api/v1/ad-spend': 'الميديا باير (zaki-mediabuyer) يقرأ الإنفاقَ اليوميَّ لكلِّ إعلانٍ بتوكنٍ بصلاحية ads.spend.read ليحسب تكلفةَ الطلب — المستدعي في مستودعٍ آخر',
  '/api/v1/landing/health': 'نظامُ صفحات الهبوط المنفرد (src/server/oms.ts) يفحص الاتصال والمفتاح — المستدعي في مستودعٍ آخر',
  '/api/v1/landing/products': 'نظامُ صفحات الهبوط يعرض كلَّ منتجات الشركة لمن يبني صفحة — المستدعي في مستودعٍ آخر',
  '/api/v1/landing/stores': 'نظامُ صفحات الهبوط يعرض متاجر البلد حين يضيف المالك بلداً أو متجراً — المستدعي في مستودعٍ آخر',
  '/api/v1/landing/products/[id]': 'نظامُ صفحات الهبوط يرسم الصفحة من منتجها وعروضها — المستدعي في مستودعٍ آخر',
  '/api/v1/landing/geo/[country]': 'نظامُ صفحات الهبوط يملأ قائمة المدن في النموذج — المستدعي في مستودعٍ آخر',
  '/api/v1/landing/quote': 'نظامُ صفحات الهبوط يُري الزائرَ المبلغ وأجرة التوصيل قبل الإرسال — المستدعي في مستودعٍ آخر',
  '/api/v1/landing/orders': 'بابُ الطلب من صفحات الهبوط المنفردة، يمرّ بـcreatePublicOrder — المستدعي في مستودعٍ آخر',
  '/api/v1/landing/orders/[orderNumber]/post-order-offer': 'العرضُ بعد الطلب من صفحات الهبوط المنفردة — المستدعي في مستودعٍ آخر',
  // The landing confirmation chat in Zaki pages (contract oms-lp.v1 §8) — six doors, all called from that repository.
  '/api/v1/landing/orders/[orderNumber]': 'محادثةُ تأكيد الطلب في صفحات الهبوط تقرأ الطلب كما هو الآن — المستدعي في مستودعٍ آخر',
  '/api/v1/landing/orders/[orderNumber]/confirm': 'محادثةُ تأكيد الطلب تؤكّده كما يؤكّده موظف التأكيد — المستدعي في مستودعٍ آخر',
  '/api/v1/landing/orders/[orderNumber]/cancel': 'محادثةُ تأكيد الطلب: الزبون تراجع قبل التأكيد، عبر endOrder — المستدعي في مستودعٍ آخر',
  '/api/v1/landing/orders/[orderNumber]/address': 'محادثةُ تأكيد الطلب تبدّل المحافظة والعنوان ما دام الطلب قابلًا للتعديل — المستدعي في مستودعٍ آخر',
  '/api/v1/landing/orders/[orderNumber]/offer': 'محادثةُ تأكيد الطلب تبدّل العرض بعرضٍ آخر من الكتالوج بسعره — المستدعي في مستودعٍ آخر',
  '/api/v1/landing/orders/[orderNumber]/follow-up': 'محادثةُ تأكيد الطلب تطلب اتصالًا أو موظفًا مع ملاحظة للمكتب — المستدعي في مستودعٍ آخر',
  // The abandoned carts Zaki pages sends (contract oms-lp.v1 §9, 15/11) — two doors, both called by its cart sender (src/server/carts.ts).
  '/api/v1/landing/abandoned-carts': 'صفحاتُ الهبوط ترسل السلة المهجورة بعد ربع ساعة هدوء، وتعيد إرسالها إن عدّل الزائر بياناته — المستدعي في مستودعٍ آخر',
  '/api/v1/landing/abandoned-carts/[externalId]/recovered': 'صفحاتُ الهبوط تقول إن صاحب السلة طلب بنفسه بعد إرسالها — المستدعي في مستودعٍ آخر',
  '/api/v1/landing/chat/messages': 'صفحاتُ الهبوط ترسل كل سطر من محادثة مساعدتها إلى «رسائل اللاندينج» فور كتابته (العقد §11) — المستدعي في مستودعٍ آخر',
  '/api/v1/landing/chat/updates': 'صفحاتُ الهبوط تقرأ ردود الفريق وإيقاف البوت وإرجاعه كل بضع ثوانٍ (العقد §11) — المستدعي في مستودعٍ آخر',
  '/api/call-helper/pair':
    'تطبيقُ «مساعد الاتصال» على أندرويد (apps/call-helper-android → PairActivity.kt) يبادل رمزَ الربطِ بتوكن — المستدعي برنامج Kotlin لا يقرؤه هذا المسح',
  '/api/orders/quote':
    'تطبيقُ «Zaki Orders» على أندرويد يسأل عن سعر الطلب اليدوي قبل إرساله (شاشة «+ طلب») — المستدعي برنامج Kotlin في مستودعٍ آخر لا يقرؤه هذا المسح',
};

/**
 * NO CALLER FOUND, AND NONE BUILT BY A STRING EITHER — a capability that
 * exists only as an endpoint. Reported. Deleting one is the owner's call and
 * three of them are permission-gated writes, which is exactly why nobody
 * should delete them on a sweep's word.
 */
const NO_CALLER_FOUND: Record<string, string> = {
  // Request C2, 18/11 (its DoD 4): the two old cards left «قواعد مركز التأكيد»; their doors keep GET and refuse every write (409 RULE_RETIRED) until C4 deletes them with their engine.
  '/api/settings/no-answer-rounds': 'بطاقة «نظام الجولات» انشالت بـC2 — الباب باقٍ يقرأ ويرفض الكتابة لحد ما C4 يشيله مع محرّكه',
  '/api/settings/no-answer-returns': 'بطاقة «الطلب يرجع للطابور فوراً» انشالت بـC2 — الباب باقٍ يقرأ ويرفض الكتابة لحد ما C4 يشيله مع محرّكه',
  // Built ahead of its screen, 18/11 (plan 17/11): the two read doors R9 and R14a will call. They leave this list the day the screen calls them — the guard below says so.
  // 18/11 (R9): '/api/analytics/daily' left — «اليوم»'s one chart (`dashboard/DailyChart.tsx`) calls it.
  // 18/11 (R14a1): '/api/orders/confirmation/team/[userId]' left — the drawer under a row of the team table (`performance/TeamMemberDrawer.tsx`) calls it.
  // 19/11 (W1b): '/api/inventory/placement' and '/api/inventory/placement/preview' left — the placement sheet on the balances screen (`inventory/PlacementSheet.tsx`) calls both.
  // 19/11 (W0b): '/api/geo/warehouses', '/api/geo/warehouses/[id]' and '/api/geo/warehouses/[id]/keepers' left — the «المخازن» card under each country of the geo screen (`geo/WarehousesCard.tsx`) calls all three.
  // 20/11 (W3b): the four stock-transfer doors of W3a left — the screen «نقل البضاعة» (`screens/StockTransfersScreen.tsx`) calls the list, the send, the receive, the cancel and the difference.
  // 20/11 (W6b): the three stock-exit doors of W6a left — the screen «إخراج بضاعة» (`screens/StockExitsScreen.tsx`) calls the list, the request, the approval and the rejection; and its month's table calls the new '/api/inventory/exits/month'.
  // 20/11 (Q4a): NO_CALLER_FOUND for a LIBRARY, not a route — `src/lib/confirmation-rules.ts` (the owner's own rules and `ruleFor`) is read by nothing yet; no route is added, so nothing enters this list. Its own test pins «no importer» and Q4b removes that pin when the pull reads it.
  // 21/11 (Q4b): that pin is gone — `employee-numbers.ts` reads the table and the pull, the claim, «الزبون على الخط», the hold, the release job, the queue door and «افحص موظفة» ask it. Still no route is added.
  // 19/11 (Q1b): '/api/confirmation/rules/people' left — the «مين مربوطة بالقواعد» section of the rules page (`confirmation/DeskPeopleTable.tsx`) calls it.
  // 21/11 (W7c): '/api/inventory/pairs' and '/api/inventory/pairs/[id]' (W7a) left — the twin picker of the transfer form (`inventory/TransferAcross.tsx`) proposes, saves and removes pairs.
  // 21/11 (W7c): '/api/inventory/transfers/[id]/approve' (W7b) left — the owner's «اعتمد وابعت» on the screen «نقل البضاعة» (`screens/StockTransfersScreen.tsx`) calls it.
  // 28/11 (the confirmation centre's rebuild, stage 1): a store's own centre settings, built ahead of its screen — «مركز القواعد» (stage 5) calls it, and it leaves this list then.
  '/api/settings/confirmation-center/seats': 'أدوار مكتب التأكيد وقواعد كل دور (المرحلة 1-ب) — شاشتها «مركز القواعد» بالمرحلة 5، وبتطلع من القايمة وقتها',
  // 1/12 (RE2a1, محرر القواعد): the rules engine's door and its switch, built ahead of the editor — the Phase 3 screen calls both, and they leave this list then.
  '/api/orders/[id]/finance': 'لقطةُ مالِ الطلبِ ودفترُه — لا نافذةَ تطلبها، وشاشةُ الطلب تقرأ /api/orders/[id] وحدها',
  '/api/orders/[id]/call-logs': 'المسارُ باقٍ وتعليقُ OrderDetailModal نفسه يقول إنه عاش هناك ولم يرسمه شيء',
  // 21/11 (W5b): the five count-sheet doors of W5a left — the screen «الجرد» (`screens/StockCountsScreen.tsx`) calls the list and the open, the sheet and its answers, the submit, the approval and the void; and its «كشف عهدة الأمين» calls the new '/api/inventory/counts/statement'.
  '/api/moderators': 'صاحبُها الوحيد كان نموذجَ «طلب جديد»، وصار يقرأ /api/orders/form-options (PR-6: الأسماء فقط، ولمن عنده «إسناد الطلبات»). باقٍ كما هو — فيه مبيعاتُ كلِّ موظف وعمولتُه خلف users.view — وتضييقُه بـteam.monitor بندٌ لاحق لا يُنفَّذ هنا',
  '/api/orders/follow-ups': 'مسكَّر (410) — طوابيرُ المتابعةِ صارت بشاشات التأكيد، والبابُ كان بلا صلاحية ويقرّر بأسماء الأدوار',
  '/api/confirmation/pull-reasons':
    'قراءةُ «ليش وصلني» بأعدادٍ فقط (طلب المالك 29/11: مقارنةُ السحب قبل النشر وبعده) — تُسأل بالعنوان من جلسةِ من معه settings.view وteam.monitor، ولا شاشةَ لها بعد',
  '/api/webhooks/couriers/[token]':
    'مسكَّر (410) — الويب هوك أُلغي بطلب المالك (2/11) والحالاتُ تُسحب من API الشركة؛ يبقى العنوانُ ليرُدَّ «أُلغي» على شركةٍ ما زالت تُرسل إليه، ولا ملفَّ عندنا يستدعيه',
  /*
   * `/api/orders/confirmation/performance` — STILL UNCALLED, BUT NO LONGER
   * «الطريقُ الأقدمُ لنفسِ الأرقام».
   *
   * The old reason was right and was two things at once: nothing calls it,
   * AND it computed the team screen's figures a second way. The second
   * half is gone — it reads `teamPerformance()` now, the one calculator —
   * so what is left is a capability no screen offers: an agent looking at
   * their own week. Wiring that to a screen or dropping it is a product
   * decision, the same shape as `SavedViews` was, and not this file's.
   */
  '/api/orders/confirmation/performance':
    'يقرأ أرقامَه من الحاسبة المشتركة ولا يكرّرها — لكنه يَعرض أداءَ الموظف لنفسه ولا شاشةَ تسأله بعد',
  // 4/12 (RE5c3): the three analysis doors (heatmap, compare, experiments) left — the «التحليل» cards (`simple/analysis/**`) call them.
  '/api/finance/summary': 'يُلخّص المالَ عبر محرّكِ التحليلاتِ الواحد، ولا شاشةَ تستدعيه — له اختبارُه فقط',
  '/api/public/stores/[store]/search': 'صفحةُ المتجر تبحث على الخادم بـsearchProducts مباشرةً؛ لا حقلَ اقتراحاتٍ يستدعي الطريق',
  '/api/orders/[id]/change-requests/preview':
    'معاينةُ طلبِ التعديلِ متعدّدِ الحقول (المرحلة ٢) — قراءةٌ صرفة بُنيت قبل واجهتِها؛ شاشةُ «تعديل الطلب» (المرحلة ٦) هي من تستدعيها',

};

describe('كلُّ صفحةٍ يقود إليها رابط', () => {
  it('sweeps every page in the app', () => {
    expect(PAGES.length).toBeGreaterThanOrEqual(70);
  });

  it('and every one is either in the navigation contract or named by a living file', () => {
    const unlinked = PAGES.filter((p) => {
      const url = urlFromFile(p, 'page.tsx');
      return !pathPattern(url).test(NAV_SOURCE) && !namedByProd(url, rel(p));
    }).map((p) => `${urlFromFile(p, 'page.tsx')}  (${rel(p)})`);
    expect(
      unlinked,
      `صفحةٌ لا تذكرها لوحةُ المسارات ولا يسمّيها ملفٌّ حيّ — بابٌ بلا مقبض:\n${unlinked.join('\n')}`
    ).toEqual([]);
  });
});

describe('كلُّ مسارِ API إمّا يستدعيه شيءٌ أو يُقال لماذا لا يظهر له مستدعٍ', () => {
  it('sweeps every route handler in the app', () => {
    expect(API_ROUTES.length).toBeGreaterThanOrEqual(200);
  });

  it('and not one of them falls outside the partition', () => {
    const known = new Set([...Object.keys(REACHED_BUT_UNSEEN), ...Object.keys(NO_CALLER_FOUND)]);
    const strangers = API_ROUTES
      .map((p) => urlFromFile(p, 'route.ts'))
      .filter((u, i) => !namedByProd(u, rel(API_ROUTES[i])) && !known.has(u));
    expect(
      strangers,
      `مسارٌ لا يستدعيه ملفٌّ حيّ ولم يُصنَّف — إمّا أن يُوصَل أو أن يُكتَب لماذا لا يُرى مستدعيه:\n${strangers.join('\n')}`
    ).toEqual([]);
  });

  it('and neither list keeps a route that now has a visible caller', () => {
    const selfOf = new Map(API_ROUTES.map((p) => [urlFromFile(p, 'route.ts'), rel(p)]));
    const stale = [...Object.keys(REACHED_BUT_UNSEEN), ...Object.keys(NO_CALLER_FOUND)]
      .filter((u) => selfOf.has(u) && namedByProd(u, selfOf.get(u)!));
    expect(stale, `مسارٌ قيل إنه بلا مستدعٍ ظاهر، وقد صار يُستدعى:\n${stale.join('\n')}`).toEqual([]);
  });

  it('and neither list names a route that no longer exists', () => {
    const live = new Set(API_ROUTES.map((p) => urlFromFile(p, 'route.ts')));
    const ghosts = [...Object.keys(REACHED_BUT_UNSEEN), ...Object.keys(NO_CALLER_FOUND)].filter((u) => !live.has(u));
    expect(ghosts, `اسمُ مسارٍ في القائمة لا وجودَ له في src/app/api:\n${ghosts.join('\n')}`).toEqual([]);
  });

  it('and every reason on both sides is a sentence a reviewer can check', () => {
    for (const [url, why] of Object.entries({ ...REACHED_BUT_UNSEEN, ...NO_CALLER_FOUND })) {
      expect([...why].length, `${url}: السبب أقصر من أن يُراجَع`).toBeGreaterThan(20);
    }
  });

  /*
   * THE TWO SIDES ARE NOT INTERCHANGEABLE, so moving a route from one to the
   * other must be a deliberate edit and not a copy-paste. A URL on both
   * lists would mean somebody did not read either.
   */
  it('and no route is claimed by both sides at once', () => {
    const both = Object.keys(NO_CALLER_FOUND).filter((u) => u in REACHED_BUT_UNSEEN);
    expect(both, `مسارٌ قيل عنه الشيءُ ونقيضُه:\n${both.join('\n')}`).toEqual([]);
  });
});


/* ═══════════════════ 4 · EXPORTS OF src/lib ═══════════════════ */

/*
 * A RATCHET, NOT A VERDICT.
 *
 * `src/lib` holds about 2,500 exported values and the sweeps above never
 * looked inside it. 89 of them are read by no production file at all: 73 by
 * tests alone, 16 by nothing (two more, deriveFollowUpState and isDecision,
 * were deleted with this section). It counts them and refuses a NEW one.
 *
 * It forces nothing to be deleted. An export that is planned, or sits on
 * another agent's ground, may stay — with the reason written beside it
 * (PLANNED_BUT_UNUSED). The 73 that tests read are frozen as they are
 * (READ_ONLY_BY_TESTS): the list can only shrink, because a name that is not
 * on it fails the moment it is dead.
 *
 * WHAT «DEAD» MEANS HERE, SAID PLAINLY: an exported function, constant, class
 * or enum whose name appears in no other production file AND nowhere else in
 * its own file beyond the line that declares it. A name that only its own file
 * reads is merely over-exported — a different, smaller sin, and not counted.
 * A name is matched as a word, so a clash with the same word elsewhere reads
 * as «used»: the sweep errs toward silence, never toward a false alarm.
 *
 * `guard-source.ts` is left out: it is the tests' own toolbox, and by design
 * nothing in production reads it.
 */
const LIB_VALUE_DECL = /^export\s+(?:declare\s+)?(?:async\s+)?(?:function\*?|const|let|var|class|enum)\s+([A-Za-z_$][\w$]*)/gm;
const LIB_EXPORT_LIST = /^export\s+(?:type\s+)?\{([^}]*)\}(?!\s*from)/gm;
const WORD = /[A-Za-z_$][\w$]*/g;
// Test support, read by tests alone by design: the guards' own toolbox, and the courier word's fixture (`wordLine` and
// `theCompanySends` build what the real feed writes, for the tests that read it back), and the world the rules engine's pull proofs run in (RE2a2).
const LIB_TEST_TOOLBOX = ['src/lib/guard-source.ts', 'src/lib/couriers/courier-said-lines.fixture.ts', 'src/lib/confirmation-center/rules-engine/pull-proof-world.ts', 'src/lib/confirmation-center/rules-engine/dryrun/fixtures.ts'];

/** Exported by `src/lib`, referenced by no production file and not by its own file either. */
function deadLibExports(): string[] {
  const words = new Map<string, Map<string, number>>();
  for (const [file, src] of TEXT) {
    const counts = new Map<string, number>();
    for (const w of src.match(WORD) ?? []) counts.set(w, (counts.get(w) ?? 0) + 1);
    words.set(file, counts);
  }
  const dead: string[] = [];
  for (const [file, src] of PROD_TEXT) {
    if (!file.startsWith('src/lib/') || !/\.tsx?$/.test(file) || LIB_TEST_TOOLBOX.includes(file)) continue;
    // a name's own declaration is one occurrence; a name listed in `export { … }` is declared AND listed
    const declared = new Map<string, number>();
    for (const m of src.matchAll(LIB_VALUE_DECL)) declared.set(m[1], 1);
    for (const m of src.matchAll(LIB_EXPORT_LIST)) {
      for (const part of m[1].split(',')) {
        const names = part.trim().replace(/^type\s+/, '').split(/\s+as\s+/);
        const name = (names[1] ?? names[0]).trim();
        if (name) declared.set(name, names[1] ? 1 : 2);
      }
    }
    for (const [name, own] of declared) {
      if ((words.get(file)?.get(name) ?? 0) > own) continue;
      let usedElsewhere = false;
      for (const [other, counts] of words) {
        if (other !== file && !isTest(other) && counts.has(name)) { usedElsewhere = true; break; }
      }
      if (!usedElsewhere) dead.push(`${file}:${name}`);
    }
  }
  return dead.sort();
}

/**
 * NEVER READ BY ANYTHING, AND KEPT ON PURPOSE — each with the reason.
 * Two kinds: planned work that has not arrived (RV132 in BACKLOG_P2.md), and
 * the storefront and landing libraries, which another agent owns and this
 * work is not allowed to touch.
 */
const PLANNED_BUT_UNUSED: Record<string, string> = {
  'src/lib/erp/counter-mode.ts:counterModeOf': 'الإدارة العامة S24 (11/12): وضع عدّاد المخزون للبلد — كتّاب الظل (S26b) بيقرأ نفس المفتاح بجملة واحدة مع الطلب (parseMode) توفيراً لرحلة؛ هاد القارئ الكامل بيقرأه أول كاتب بوضع ON (S27)، واختباره بيقرأه. سويتش «erp.link» ما انفتح لأي شركة (قرار أحمد).',
  'src/lib/erp/counter-mode.ts:setShadowGateTtl': 'الإدارة العامة S26c-4 (12/12): البوابة (هل أي بلد بالمراقبة؟) مطفية بالاختبارات (TTL=0) وبتشتغل بالإنتاج بـ5 ثواني — الاختبارات بتشغّلها/بتطفيها بهالمعدّل؛ بالإنتاج ما حدا بيغيّر المدة',
  'src/lib/erp/counter-mode.ts:setCounterMode': 'الإدارة العامة S24 (11/12): كتابة وضع عدّاد المخزون — بتنفّذها شاشة المالك/سكربت التحويل بعد S26؛ ما بتنادى من أي كود إنتاج الآن عن قصد (التشغيل قرار أحمد).',
  'src/lib/order-state.ts:assertVoidable': 'P3 (9/12): حارس الإبطال (VOIDED) كان بابه الوحيد إلغاء الإشكال، وانحذفت شاشة الإشكالات — الحارس واختباراته بيضلّوا لأي باب إبطال جاي (ما انحذفت حالة VOIDED ولا صفوفها القديمة).',
  'src/lib/whatsapp/bot/engine.ts:MAX_REPLIES_PER_HOUR': 'M12 (5/12): الثابت القديم صار القيمة الافتراضية لسقف ردود البوت بالساعة عند المالك — الدوران بيقرأ رقم المالك، واختبار الإيقاف بيقرأ هالثابت',
  'src/lib/confirmed-twin.ts:TWIN_CONFIRM_WINDOW_HOURS': 'M12 (5/12): الثابت القديم صار القيمة الافتراضية لنافذة التوأم المؤكَّد عند المالك — الدالة بتقرأ رقم المالك، واختبار الثابت بيحرس إنو الافتراضي 72',
  'src/lib/confirmation-center/rules-engine/effects.ts:NOTIFY_DAILY_CAP': 'M12 (5/12): الثابت القديم صار القيمة الافتراضية لـ«أقصى تنبيهات باليوم» عند المالك — السحب بيقرأ رقم المالك، وإثبات التنبيهات بيقرأ هالثابت ليعدّ يوم ممتلئ',
  'src/lib/decision-doors.ts:DECISION_DOORS': 'call logging (8/12): سجل كل ملف بيكتب CONFIRMED/REJECTED (الأبواب البشرية والبوتات) — decision-doors.test.ts بيقرأه وبيفشل على أي كاتب قرار جديد غير معلن',
  'src/lib/confirmation-center/guard-doors.ts:GUARD_DOORS': 'P0 (5/12): سجل كل باب بيعطي طلب لموظفة (حارس · فيتو · وضع منفصل · استرجاع مطفي) — guard-doors.test.ts بيقرأه وبيفشل على أي كاتب claimedById جديد غير معلن',
  'src/lib/confirmation-center/rules-engine/registry.ts:SECTION_AR': 'P1 (5/12): أسماء الأقسام بالعربي — شاشة المحرر (P6) بتعرضها',
  'src/lib/confirmation-center/rules-engine/registry.ts:sectionOf': 'P1 (5/12): القسم الافتراضي لقاعدة ما إلها قسم — شاشة المحرر (P6) بتجمّع القواعد فيه',
  'src/lib/twins-follow-the-pull.ts:MAX_TWINS_HELD': 'P1b (5/12): الثابت القديم صار القيمة الافتراضية لـ«أقصى طلبات نفس الزبون بتلحق السحبة» عند المالك — الدالة بتقرأ رقم المالك، واختبار الثابت بيقرأ هالثابت',
  'src/lib/winback-offers.ts:reasonDrops': 'المرحلة 6 (30/11): هل سبب الإلغاء بينزل للاسترجاع بقواعد المتجر — الاختبارات بتقرأه، وصف X2 بيعرضه على الكرت',
  'src/lib/confirmation-center-split-keys.ts:CENTER_PERMISSION_KEYS': 'الأساس (30/11): قائمة مفاتيح مركز التأكيد الثلاثة — صفوف R5 وD4 بتقرأها لشاشة القواعد والتوزيع',
  'src/lib/confirmation-center-split-keys.ts:CENTER_SUPERVISOR_KEYS': 'الأساس (30/11): اللي بتاخده المشرفة — الـmigration والتست بيقروها، والشاشات اللاحقة بتعرضها',
  'src/lib/confirmation-center-split-keys.ts:CENTER_SUPERVISOR_ROLE': 'الأساس (30/11): اسم دور المشرفة — الـmigration والتست بيقروه، والشاشات اللاحقة بتعرضه',
  'src/lib/confirmation-center/conflicts.ts:findPlanConflicts': 'عقد الخطة (R5): صف R5-plan بيستورده ليعرض التعارضات وهو بيبني الخطة، وصف E1 بيحكم فيها — الحفظ بيحكم بنفس الدالة',
  'src/lib/confirmation-center/settings-model.ts:PLAN_CLOSES_INTO_AR': 'عقد الخطة (R5): اسم المكان اللي بتسكّر عليه الخطة — R5-plan بيكتبه بالشاشة وE1 بينفّذه',
  'src/lib/confirmation-center/settings-model.ts:validateNoAnswerPlan': 'عقد الخطة (R5): شكل خطة «لا رد» الواحدة — R5-plan وE1 بيستورده، والحفظ بيفحص الشكل نفسه',
  'src/lib/no-answer-rounds-switch.ts:saveRoundsSwitch': 'C2 (18/11): بابه صار يرفض الكتابة — كود المحرّك باقٍ لحد C4 (14 يوم استقرار وكلمة المالك)',
  'src/lib/no-answer-returns-switch.ts:saveReturnsSwitch': 'C2 (18/11): بابه صار يرفض الكتابة — كود المحرّك باقٍ لحد C4 (14 يوم استقرار وكلمة المالك)',
  'src/lib/no-answer-returns.ts:firstRetryByDue': 'مواصفة ترتيب الإعادات التي تثبّتها فحوص no-answer-retry-order؛ الإنتاج يقرأ نفس الترتيب عبر firstRetryWithDue (الخطوة D1) — تبقى الدالة المرجع',
  'src/lib/confirmation-workflow.ts:HUMAN_ONLY_REJECTION_REASONS': 'قاعدة «السيرفر ما يختار سبباً عن إنسان» لا يفرضها كود بعد — RV132',
  'src/lib/product-grade.ts:REFUSED_BANDS': 'سجلّ القرارات المرفوضة مخطّط له — RV132',
  'src/lib/countdown.ts:EXAMPLE_BADGE': 'محرّر صفحات الهبوط يقرؤه لاحقاً — RV132 ومسار الهبوط لوكيله',
  'src/lib/order-locks.ts:atomicVersionedUpdate': 'بدائية التحديث المتفائل على نسخة الطلب، مخطّطة — RV132',
  'src/lib/order-state.ts:whereReturned': 'عائلة تعريفات حالة الطلب، مخطّطة — RV132',
  'src/lib/order-state.ts:whereEverConfirmed': 'عائلة تعريفات حالة الطلب، مخطّطة — RV132',
  'src/lib/order-state.ts:whereConfirmationRefused': 'عائلة تعريفات حالة الطلب، مخطّطة — RV132',
  'src/lib/shortfall.ts:SHORTFALL_AR': 'توأم SHORTFALL_KIND في عائلة المال، وبقيّة هذا الملف عليه عمل جارٍ — يُترك لصاحبه',
  'src/lib/landing-dynamic.ts:safeStyleValue': 'مكتبة الهبوط لوكيل المتجر — لا تُلمس من خارج فرعه',
  'src/lib/landing-html-sanitize.ts:LANDING_VARIABLES': 'مكتبة الهبوط لوكيل المتجر — لا تُلمس من خارج فرعه',
  'src/lib/landing-pages.ts:LANDING_PAGE_MIN_QTY': 'مكتبة الهبوط لوكيل المتجر — لا تُلمس من خارج فرعه',
  'src/lib/landing-pages.ts:LANDING_PAGE_MAX_QTY': 'مكتبة الهبوط لوكيل المتجر — لا تُلمس من خارج فرعه',
  'src/lib/landing-structure.ts:slotCopySchema': 'مكتبة الهبوط لوكيل المتجر — لا تُلمس من خارج فرعه',
  'src/lib/landing-tracking.ts:META_PIXEL_EVENTS': 'مكتبة الهبوط لوكيل المتجر — لا تُلمس من خارج فرعه',
  'src/lib/landing-tracking.ts:pixelActive': 'مكتبة الهبوط لوكيل المتجر — لا تُلمس من خارج فرعه',
  'src/lib/store-theme.ts:storedLayoutOf': 'مكتبة المتجر لوكيل المتجر — لا تُلمس من خارج فرعه',
  // 19/11, warehouse plan W0a: the three questions every stock door of the plan will ask; the first readers are W1a (placement) and W2a (receiving). Each line leaves with its first reader.
  // 19/11 (W1a): 'src/lib/warehouses.ts:storeIsPlaced' and ':warehousesOfStore' left — the placement door (`/api/inventory/placement`) reads both.
  // 20/11, rules plan Q4a: the owner's own rules were an inert table and resolver. 21/11 (Q4c): 'src/lib/confirmation-rules.ts:overlapRefusal' and ':CONFIRMATION_RULE_TEMPLATES' left — the rules screen's doors (/api/confirmation/rules, …/[id], …/preview) read both.
  // 19/11 (W2a): 'src/lib/warehouses.ts:reachesWarehouse' left — the receiving and production doors ask it for the warehouse a placed store's units land in.
};

/**
 * READ BY TESTS ALONE — the 73 frozen at the day this section was written.
 * Not a promise that they are right, only that there are no more than these.
 * Wire one into production, or delete it, and nothing here needs to change.
 */
const READ_ONLY_BY_TESTS: Record<string, string[]> = {
  'src/lib/ads/meta.ts': ['metaDate'],
  'src/lib/agent-custody-totals.ts': ['isStillOut'],
  'src/lib/apps/contract.ts': ['goldenBodies'],
  'src/lib/block-look.ts': ['fontsUsed'],
  'src/lib/business-calendar.ts': ['isWithinBusinessHours'],
  'src/lib/campaigns.ts': ['campaignProductId'],
  'src/lib/catalog-query.ts': ['priceBounds'],
  'src/lib/channel-score.ts': ['channelBand'],
  'src/lib/commission-fairness.ts': ['countsTowardCommission'],
  'src/lib/conversions/types.ts': ['isTrigger', 'isValueSource'],
  'src/lib/couriers/words.ts': ['COURIER_CODES_READ'],
  'src/lib/couriers/index.ts': ['registerAdapter'],
  'src/lib/customer-filters.ts': ['segmentMatches'],
  'src/lib/employee-shift.ts': ['hasOwnShift'],
  'src/lib/exposure.ts': ['CUSTOMER_FIELDS'],
  'src/lib/geo-removal.ts': ['STORE_TABLE_MODELS'],
  'src/lib/landing-domain.ts': ['pathForHost'],
  'src/lib/landing-structure.ts': ['PROOF_SERVED', 'LEGAL_PAGES', 'SECTIONS_THE_TEN_NEED'],
  'src/lib/launch-flags.ts': ['isFlagOn', 'assertFlagOpen'],
  'src/lib/order-refusals.ts': ['orderLockedBy'],
  'src/lib/order-shape-risk.ts': ['differs'],
  'src/lib/order-state.ts': ['stateAgeMinutes', 'cancelledBeforeShipping', 'assertCancellable'],
  'src/lib/order-tracking.ts': ['TRACKING_FIELDS', 'everyStateIsSpoken'],
  'src/lib/outbound-limit.ts': ['forgetOutboundLimits'],
  'src/lib/penalty-service.ts': ['penaltiesOwed'],
  'src/lib/pii-access.ts': ['forgetCustomerAccess'],
  'src/lib/pii-alert.ts': ['distinctCustomers'],
  'src/lib/postponed-filters.ts': ['whenOf'],
  'src/lib/price-honesty.ts': ['MIN_PRICE_SAMPLE'],
  'src/lib/product-grade.ts': ['productBand'],
  'src/lib/profit-summary.ts': ['PROFIT_FIELDS'],
  'src/lib/public-address.ts': ['domainIsLive'],
  'src/lib/public-media-server.ts': ['forgetPublicMedia'],
  'src/lib/reset-token.ts': ['sameToken'],
  'src/lib/reviews.ts': ['PUBLIC_REVIEW_FIELDS'],
  'src/lib/selling-blocks.ts': ['familyNameAr'],
  'src/lib/settlement-decisions.ts': ['DECISION_MATRIX'],
  'src/lib/settlement.ts': ['parseStatementCsv'],
  'src/lib/shipment-cancel.ts': ['IN_FLIGHT_AR'],
  'src/lib/store-facts.ts': ['factsFor'],
  'src/lib/store-families.ts': ['voicesOf'],
  'src/lib/store-filter.ts': ['belongsToStore'],
  'src/lib/store-search.ts': ['suggestProducts'],
  'src/lib/store-skin.ts': ['NUMERAL_CSS', 'FEATURES_SERVED', 'skinVars'],
  'src/lib/store-templates.ts': ['TEMPLATES_PLANNED'],
  'src/lib/store-theme.ts': ['headingFont', 'menuFont'],
  'src/lib/store-world.ts': ['worldIsReadable'],
  'src/lib/structured-data.ts': ['storeJsonLd'],
  'src/lib/superseded.ts': ['isSuperseded'],
  'src/lib/system-themes.ts': ['CHART_SERIES'],
  'src/lib/telegram/labeled-order.ts': ['LABEL_TEXTS'],
  'src/lib/test-store.ts': ['benchOnly'],
  'src/lib/theme-decoration.ts': ['PIECES', 'photographsOf'],
  'src/lib/totp.ts': ['currentCode'],
  'src/lib/parcel-tracking/filters.ts': ['isTask'],
  'src/lib/parcel-tracking/priority.ts': ['countMatching'],
  'src/lib/tracking/tracking-types.ts': ['pixelScopeKind'],
  'src/lib/trusted-device.ts': ['rememberedBadPasswords', 'forgetBadPasswords'],
  'src/lib/two-factor.ts': ['wasOriginallyRequired'],
  'src/lib/user-commission-rate.ts': ['readCommissionRate'],
};
const READ_ONLY_BY_TESTS_KEYS = new Set(
  Object.entries(READ_ONLY_BY_TESTS).flatMap(([file, names]) => names.map((n) => `${file}:${n}`))
);

describe('كلُّ تصديرٍ في src/lib إمّا يقرؤه كودُ الإنتاج أو هو على القائمتين — ولا يزيد', () => {
  const dead = deadLibExports();

  it('and the sweep found the exports — a sweep that counts nothing proves nothing', () => {
    // the 73 read by tests and the 16 planned are all dead today; losing either means the sweep went blind
    expect(dead.length, 'المسحُ لم يجد تصديراً واحداً غيرَ مستعمل').toBeGreaterThanOrEqual(60);
  });

  it('and no NEW export is left unread: use it, delete it, or write why it waits', () => {
    const stranger = dead.filter((d) => !(d in PLANNED_BUT_UNUSED) && !READ_ONLY_BY_TESTS_KEYS.has(d));
    expect(
      stranger,
      `تصديرٌ في src/lib لا يقرؤه أيُّ ملفِّ إنتاج — استعمِلْه، أو احذفْه، أو اكتبْ سبب بقائه في PLANNED_BUT_UNUSED:\n${stranger.join('\n')}`
    ).toEqual([]);
  });

  it('and a planned export is still unread, still there, and has a reason a reviewer can check', () => {
    const stale = Object.keys(PLANNED_BUT_UNUSED).filter((k) => !dead.includes(k));
    expect(stale, `سببُ بقاءٍ لتصديرٍ صار يُستعمل أو حُذف — شِلْه من القائمة:\n${stale.join('\n')}`).toEqual([]);
    for (const [key, why] of Object.entries(PLANNED_BUT_UNUSED)) {
      expect([...why].length, `${key}: السبب أقصر من أن يُراجَع`).toBeGreaterThan(20);
    }
  });

  it('and no export is on both lists at once', () => {
    const both = Object.keys(PLANNED_BUT_UNUSED).filter((k) => READ_ONLY_BY_TESTS_KEYS.has(k));
    expect(both, `تصديرٌ على القائمتين معاً:\n${both.join('\n')}`).toEqual([]);
  });
});
