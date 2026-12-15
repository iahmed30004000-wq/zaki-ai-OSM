import { describe, expect, it } from 'vitest';
import { readdirSync, statSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { repoFile, stripComments } from '@/lib/guard-source';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — THE OWNER'S MOVE OF PIECES BETWEEN TWO PRODUCTS HAS ONE DOOR AND ONE WRITER (13/12; PR-7)
 *
 *  1. ONE WRITER: `moveBetweenProducts` / `runMove` are called from `piece-correction/product-move.ts` and from
 *     `POST /api/products/[id]/move-pieces` — nowhere else. A second route that moves pieces between products is a second set
 *     of rules (who may, what is free, what the cost does).
 *  2. THE LEDGER'S WORDS are the move's own. `PRODUCT_MOVE_OUT` / `PRODUCT_MOVE_IN` are written by that one writer (and named
 *     where the ledger types are declared and drawn) — and they are not `SUCCESSOR_*`: a report must tell the owner's hand from
 *     the automatic link. `sendToSuccessor` still has exactly one caller (the returns desk), unchanged.
 *  3. IT TOUCHES NO MONEY OF ANY ORDER: no price, commission, wallet, profit or order cost is named by the writer. The cost of
 *     the pieces moves between two products' batches, and that is all.
 *  4. IT WORKS ON THE TRANSACTION IT IS GIVEN: the writer imports `db` only as a type, and the door writes nothing itself.
 *  5. THE SCREEN OPENS ONLY FOR WHO HAS BOTH KEYS, and the only caller of the door from the browser is its own dialog.
 *
 * Blockers: a new writer of those ledger words · money named in the writer · the door writing on its own.
 * ═══════════════════════════════════════════════════════════════════════
 */

const ROOT = join(process.cwd(), 'src');
function sources(): { rel: string; src: string }[] {
  const out: { rel: string; src: string }[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push({ rel: `/${relative(process.cwd(), p).split('\\').join('/')}`, src: readFileSync(p, 'utf8') });
    }
  };
  walk(ROOT);
  return out;
}
const SOURCES = sources();
const code = (s: { src: string }) => stripComments(s.src);
const filesWith = (needle: RegExp) => SOURCES.filter((s) => needle.test(code(s))).map((s) => s.rel).sort();

const WRITER = '/src/lib/piece-correction/product-move.ts';
const DOOR = '/src/app/api/products/[id]/move-pieces/route.ts';

describe('one writer, one door', () => {
  it('the sweep reads the real tree (a guard that reads nothing proves nothing)', () => {
    expect(SOURCES.length).toBeGreaterThan(1000);
    expect(SOURCES.some((s) => s.rel === WRITER)).toBe(true);
    expect(SOURCES.some((s) => s.rel === DOOR)).toBe(true);
  });

  it('`moveBetweenProducts` and `runMove` are called only by the writer itself and by the door', () => {
    expect(filesWith(/\b(moveBetweenProducts|runMove)\s*\(/)).toEqual([DOOR, WRITER].sort());
  });

  it('only the door imports the writer', () => {
    expect(filesWith(/from\s+['"]@\/lib\/piece-correction\/product-move['"]/)).toEqual([DOOR]);
  });

  it('the move’s ledger words are named only by the writer and by the files that declare and draw the ledger', () => {
    expect(filesWith(/PRODUCT_MOVE_(OUT|IN)/)).toEqual(
      ['/src/components/screens/InventoryMovementsScreen.tsx', '/src/lib/piece-correction/product-move.ts', '/src/lib/receiving.ts', '/src/lib/variant-stock.ts'].sort()
    );
    // a ledger line of the move is CREATED by the writer (the source's) and by the receiving door it calls (the target's) — nobody else
    const creates = SOURCES.filter((s) => /PRODUCT_MOVE_(OUT|IN)/.test(code(s)) && /inventoryMovement\.create\s*\(/.test(code(s))).map((s) => s.rel);
    expect(creates).toEqual([WRITER, '/src/lib/receiving.ts'].sort());
  });

  it('the owner’s move is NOT the automatic link: its words are not SUCCESSOR_*, and `sendToSuccessor` keeps its one definition and one caller', () => {
    const w = code({ src: repoFile(WRITER) });
    expect(w).not.toMatch(/SUCCESSOR_/);
    expect(w).not.toMatch(/sendToSuccessor/);
    // the definition, and the returns desk's one call (`return-pieces.ts`) — neither the writer nor the door joined them
    expect(filesWith(/\bsendToSuccessor\s*\(/)).toEqual(['/src/lib/piece-correction/return-pieces.ts', '/src/lib/piece-correction/stock.ts']);
  });

  it('the SUCCESSOR_* words keep their writers (nothing of this PR joined them)', () => {
    expect(filesWith(/['"]SUCCESSOR_(OUT|IN)['"]/)).toEqual(['/src/lib/piece-correction/stock.ts', '/src/lib/receiving.ts', '/src/lib/variant-stock.ts'].sort());
  });
});

describe('the writer touches no money of any order', () => {
  const w = code({ src: repoFile(WRITER) });
  it('names no price, commission, wallet, profit, order cost or settlement', () => {
    for (const word of ['estimatedCostOfGoods', 'commission', 'Commission', 'wallet', 'Wallet', 'profit', 'Profit', 'totalAmount', 'sellingPrice', 'basePrice', 'deliveryFee', 'settlement', 'Settlement', 'fund', 'Fund']) {
      expect(w, word).not.toContain(word);
    }
  });
  it('imports no module of orders, money, commission or wallets — only the stock’s own', () => {
    const imports = [...w.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    for (const i of imports) expect(i, i).not.toMatch(/order-|commission|wallet|profit|finance|settlement|money-flow|statement/);
    expect([...imports].sort()).toEqual(
      [
        '@prisma/client', // types only
        '@/lib/db', // a type only (checked below)
        '@/lib/batch-family', // the cost of a run and the rows split from it — the draw-down's own
        '@/lib/money',
        '@/lib/product-variants',
        '@/lib/receiving',
        '@/lib/stock-buckets',
        '@/lib/stock-buckets-page', // only the page reader's own CONSTANTS (the snapshot statement and the planner settings) — never its read
        '@/lib/variant-stock',
        '@/lib/warehouse-intake',
        './successor',
        'node:crypto',
      ].sort()
    );
  });
  it('its raw statements are only the settings and the one sorted lock of the transaction it opens — local to it (`true`), never a write', () => {
    expect(w).not.toMatch(/\$executeRaw\b|\$queryRawUnsafe/);
    // the ONE unsafe statement is the page reader's own constant (never built from anything the person sent), in the preview alone
    expect([...w.matchAll(/\$executeRawUnsafe\(([^)]*)\)/g)].map((m) => m[1])).toEqual(['SNAPSHOT_START']);
    const raw = [...w.matchAll(/\$queryRaw`([^`]*)`/g)].map((m) => m[1]);
    expect(raw).toEqual([
      // the preview's: the snapshot's settings (a statement ceiling, then the two planner settings)
      "SELECT set_config('statement_timeout', ${STATEMENT_TIMEOUT}, true), set_config('plan_cache_mode', ${PLAN_CACHE_MODE}, true), set_config('jit', ${JIT_MODE}, true)",
      // the move's: the two planner settings, nothing else
      "SELECT set_config('plan_cache_mode', ${PLAN_CACHE_MODE}, true), set_config('jit', ${JIT_MODE}, true)",
    ]);
    for (const r of raw) expect(r).not.toMatch(/\b(insert|update|delete|truncate|drop|alter|lock)\b/i);
    // the move's settings are the first statement of the transaction `runMove` opens, before `moveBetweenProducts` takes its locks
    const run = w.slice(w.indexOf('export async function runMove'));
    expect(run.indexOf('$queryRaw')).toBeGreaterThan(-1);
    expect(run.indexOf('$queryRaw')).toBeLessThan(run.indexOf('moveBetweenProducts(tx'));
  });
  it('the preview is a read-only snapshot: the snapshot statement first, then the settings, then the reads — and no lock, no write, no move', () => {
    const body = w.slice(w.indexOf('export async function readMovePreview'), w.indexOf('class Rollback'));
    expect(body.indexOf('$executeRawUnsafe(SNAPSHOT_START)')).toBeGreaterThan(-1);
    expect(body.indexOf('$executeRawUnsafe(SNAPSHOT_START)')).toBeLessThan(body.indexOf('$queryRaw'));
    expect(body.indexOf('$queryRaw')).toBeLessThan(body.indexOf('readMoveState(tx'));
    expect(body).toContain('PREVIEW_READ');
    expect(body).not.toMatch(/returnPlace|lockVariants|moveBetweenProducts|drawDownStock|receiveStock|changeVariants|\.(create|update|updateMany|upsert|delete)\s*\(/);
  });
  it('the colours’ rows are locked in ONE sorted statement BEFORE any of them is written, and free is asked again AFTER the last write', () => {
    const move = w.slice(w.indexOf('export async function moveBetweenProducts'), w.indexOf('export const PREVIEW_READ'));
    expect(move.indexOf('lockVariants(tx')).toBeGreaterThan(-1);
    expect(move.indexOf('lockVariants(tx')).toBeLessThan(move.indexOf('productVariant.updateMany'));
    expect(move.indexOf('lockVariants(tx')).toBeLessThan(move.indexOf('productVariant.update('));
    const check = move.indexOf('assertNothingHeldWasTaken(tx');
    expect(check).toBeGreaterThan(move.indexOf('changeVariants(tx'));
    expect(check).toBeGreaterThan(move.indexOf('productVariant.update({'));
    expect(check).toBeLessThan(move.indexOf('return {'));
  });
  it('the two sentences of `drawDownStock` that the writer turns into refusals are still the receiving door’s own words (reworded, they would become a 500 unnoticed)', () => {
    const receiving = repoFile('/src/lib/receiving.ts');
    for (const prefix of ['المخزون غير كافٍ', 'المخزون عم يتغيّر']) {
      expect(receiving, prefix).toContain(prefix);
      expect(w, prefix).toContain(`startsWith('${prefix}')`);
    }
  });
  it('reads one order — to know it was received by the returns desk — and writes none', () => {
    expect(w).not.toMatch(/\.order\.(update|updateMany|create|delete|deleteMany|upsert)\b/);
    expect([...w.matchAll(/\btx\.order\.(\w+)/g)].map((m) => m[1])).toEqual(['findFirst']);
  });
});

describe('it works on the transaction it is given, and the door writes nothing on its own', () => {
  it('the writer imports `db` only as a type', () => {
    const src = repoFile(WRITER);
    expect(src).toMatch(/import type \{ db \} from '@\/lib\/db';/);
    expect(src).not.toMatch(/import \{[^}]*\bdb\b[^}]*\} from '@\/lib\/db'/);
  });

  it('the door has no write of its own: every stock write goes through `runMove`', () => {
    const d = code({ src: repoFile(DOOR) });
    expect(d).not.toMatch(/\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\s*\(/);
    expect(d).not.toMatch(/\$(executeRaw|queryRaw|transaction)/);
    expect(d).not.toMatch(/\bdb\.\w+\.(create|update|delete|upsert)/);
    expect(d).toMatch(/runMove\(/);
  });

  it('the preview goes through the snapshot reader — the door never opens a transaction or reads the move’s state itself', () => {
    const d = code({ src: repoFile(DOOR) });
    expect(d).toMatch(/readMovePreview\(db,/);
    expect(d).not.toMatch(/readMoveState/);
  });

  it('the door asks for BOTH keys right after the session, before it reads, claims or writes anything', () => {
    const d = code({ src: repoFile(DOOR) });
    expect(d).toMatch(/can\(user, 'inventory\.adjust'\) && can\(user, 'products\.piece_correction'\)/);
    const handler = (name: string, until: string) => {
      const from = d.indexOf(`export async function ${name}`);
      return d.slice(from, d.indexOf(until, from));
    };
    const get = d.slice(d.indexOf('export async function GET'), d.indexOf('export async function POST'));
    expect(get.indexOf('requireContext()')).toBeGreaterThan(-1);
    expect(get.indexOf('denied(')).toBeGreaterThan(get.indexOf('requireContext()'));
    expect(get.indexOf('denied(')).toBeLessThan(get.indexOf('db.product.findMany'));
    expect(get.indexOf('denied(')).toBeLessThan(get.indexOf('readMovePreview('));
    const post = handler('POST', '\n}\n');
    expect(post.indexOf('denied(')).toBeGreaterThan(post.indexOf('requireContext()'));
    expect(post.indexOf('denied(')).toBeLessThan(post.indexOf('req.clone()'));
    expect(post.indexOf('denied(')).toBeLessThan(post.indexOf('withAppIdempotency('));
    expect(post.indexOf('denied(')).toBeLessThan(post.indexOf('await carry('));
  });

  it('a real move goes through the idempotency ledger; only a literal rehearsal skips it', () => {
    const d = code({ src: repoFile(DOOR) });
    expect(d).toMatch(/withAppIdempotency\(req, key, carry\)/);
    expect(d).toMatch(/peek\?\.dryRun === true/);
    expect(d).toMatch(/IDEMPOTENCY_KEY_REQUIRED/);
  });

  it('the audit row is written only for a move that happened, with no money in it', () => {
    const d = code({ src: repoFile(DOOR) });
    const audit = d.slice(d.indexOf('logAudit({'), d.indexOf('});', d.indexOf('logAudit({')) + 3);
    expect(audit).toContain("action: 'PRODUCT_PIECES_MOVED'");
    expect(audit).not.toMatch(/cost|price|Cost|Price|phone|address|customer/);
    // …and it sits directly inside `if (!result.dryRun) {` — a rehearsal never writes it
    const guard = d.indexOf('if (!result.dryRun) {');
    expect(guard).toBeGreaterThan(-1);
    expect(d.slice(guard + 'if (!result.dryRun) {'.length, d.indexOf('logAudit({'))).toMatch(/^\s*await\s*$/);
  });
});

describe('the screen', () => {
  it('opens on the product page only for a person with BOTH keys', () => {
    const page = code({ src: repoFile('/src/components/screens/ProductDetailScreen.tsx') });
    expect(page).toMatch(/const canMovePieces = userCan\(currentUser, 'inventory\.adjust'\) && userCan\(currentUser, 'products\.piece_correction'\);/);
    expect(page).toMatch(/\{canMovePieces && <ProductMovePieces productId=\{productId\} \/>\}/);
  });

  it('the dialog is the only caller of the door from the browser', () => {
    const callers = SOURCES.filter((s) => /\/api\/products\/[^\s'"`]*\/move-pieces/.test(code(s)) && !s.rel.startsWith('/src/app/api/')).map((s) => s.rel);
    expect(callers).toEqual(['/src/components/products/MovePiecesDialog.tsx']);
  });

  it('the dialog computes no figure: no arithmetic on costs, no rounding, no stock maths', () => {
    const dlg = code({ src: repoFile('/src/components/products/MovePiecesDialog.tsx') });
    expect(dlg).not.toMatch(/Math\.(round|floor|ceil|min|max)\(/);
    expect(dlg).not.toMatch(/toFixed\(/);
    expect(dlg).not.toMatch(/(unitCost|costOut|costIn|roundingGap)\s*[*/+-]/);
    expect(dlg).not.toMatch(/[*/+-]\s*(unitCost|costOut|costIn|roundingGap)/);
  });
});
