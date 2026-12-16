import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * EVERY WRITER OF THE FACTS THAT TAKE A PARCEL OFF THE SHELF CALLS `shadowShelf` — OR SAYS WHY NOT (S26c-2).
 *
 * `shippedAt` and `shippingStatus` (and the status of the order's batch) decide whether a parcel is with the courier (`order-seal.handedToCourierWhere`) — since PR-6 of the stock buckets
 * (15/12) THAT is the question the counters ask, not the legacy `order-state.offTheShelfWhere` (waybill printed or shipped), so `labelPrintedAt` alone no longer moves a counter. It stays in
 * `FACTS` and the label press stays a listed caller on purpose: the shelf's own figures still read it, and a future change of that press must not slip past this guard. In SHADOW the counters
 * follow the courier's rule through ONE function, `shadowShelf(tx, orderId)` (`erp/shadow-shelf.ts`), which every writer of those facts calls after its own write. A writer that forgets leaves a counter on the wrong side of
 * the shelf, and `compare-counters` — read only on purpose — is what finally shows it. This test is the other half: it FINDS the writers by reading the source (the TypeScript syntax tree,
 * not a grep), and fails for a file that writes one of the three and is neither calling `shadowShelf` nor listed below with the reason it does not need to.
 *
 * What it finds in every non-test file of `src/` and `scripts/`:
 *   (1) a write to an order — `.order.update|updateMany|create|createMany|upsert(…)` — whose data names one of the three facts;
 *   (2) an object that names one of them with a value that is written, not asked (a literal, a date, a ternary), outside a filter (`where`, `select`, `OR`…): the builders of a write, like
 *       `leavesTheShipment()`, which a writer spreads into its data;
 *   (3) a raw `UPDATE "orders"` statement.
 * A NEW file that does any of these fails here until it calls `shadowShelf` (or `shadowShelfAll`) or is added to `EXEMPT` with its reason: that is the whole point.
 */

const FACTS = new Set(['shippingStatus', 'labelPrintedAt', 'shippedAt']);
const FILTER_KEYS = new Set(['where', 'select', 'orderBy', 'include', 'OR', 'AND', 'NOT', 'some', 'every', 'none', 'groupBy', 'having', 'cursor', 'distinct']);
const WRITES = new Set(['update', 'updateMany', 'create', 'createMany', 'upsert']);
const ROOT = process.cwd();

function* files(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === 'node_modules' || name === '.next') continue;
      yield* files(p);
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) yield p;
  }
}

const keyName = (p: ts.PropertyName) => p.getText().replace(/['"]/g, '');

function writesFacts(path: string, text: string): boolean {
  if (/UPDATE\s+"orders"[\s\S]{0,400}?(shippingStatus|labelPrintedAt|shippedAt)/i.test(text)) return true; // (3)
  const sf = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  let found = false;
  const inFilter = (n: ts.Node) => {
    for (let p: ts.Node | undefined = n.parent; p; p = p.parent) if (ts.isPropertyAssignment(p) && FILTER_KEYS.has(keyName(p.name))) return true;
    return false;
  };
  const visit = (n: ts.Node) => {
    if (found) return;
    // (1) a write to an order whose data names a fact
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && WRITES.has(n.expression.name.text)) {
      const recv = n.expression.expression;
      if (ts.isPropertyAccessExpression(recv) && recv.name.text === 'order' && n.arguments[0] && ts.isObjectLiteralExpression(n.arguments[0])) {
        for (const prop of n.arguments[0].properties) {
          if (ts.isPropertyAssignment(prop) && ['data', 'update', 'create'].includes(keyName(prop.name)) && ts.isObjectLiteralExpression(prop.initializer)) {
            if (prop.initializer.properties.some((x) => (ts.isPropertyAssignment(x) || ts.isShorthandPropertyAssignment(x)) && FACTS.has(keyName(x.name)))) found = true;
          }
        }
      }
    }
    // (2) a written value of a fact, outside a filter
    if (ts.isPropertyAssignment(n) && FACTS.has(keyName(n.name)) && !inFilter(n)) {
      const v = n.initializer;
      const written =
        ts.isStringLiteralLike(v) || v.kind === ts.SyntaxKind.NullKeyword || ts.isNewExpression(v) || ts.isConditionalExpression(v) || ts.isTemplateExpression(v) ||
        (ts.isAsExpression(v) && ts.isStringLiteralLike(v.expression));
      if (written) found = true;
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
}

function detected(): string[] {
  const out: string[] = [];
  for (const root of ['src', 'scripts']) {
    for (const f of files(join(ROOT, root))) {
      const text = readFileSync(f, 'utf8');
      if (!/shippingStatus|labelPrintedAt|shippedAt/.test(text)) continue;
      if (writesFacts(f, text)) out.push(relative(ROOT, f).split('\\').join('/'));
    }
  }
  return out.sort();
}

/** Files that name a fact in a written position and do NOT call `shadowShelf` — each with the reason it does not need to. */
const EXEMPT: Record<string, string> = {
  'src/lib/matching-force.ts':
    "the matching card's forced pair (15/12): an on-the-road parcel goes through `recordPartialDelivery` (which follows the shelf); a parcel already recorded delivered had its stock consumed whole and the counters follow when the returns desk counts it back (`shadowReturn`) — nothing here moves a batch or a counter itself",
  'src/app/api/moderators/route.ts':
    "a filter or a read: the fact appears in a WHERE fragment, a type or a sample, never as a value written to an order",
  'src/app/api/ops/shipments/route.ts':
    "puts an order on a trolley: READY_FOR_PICKUP is neither handed to the courier (`handedToCourierWhere` leaves it out on purpose: only the handover press, `shipping-batches/[id]`, takes the trolley) nor off the shelf before a waybill, so the counter does not move",
  'src/app/api/ops/tracking/write-off/route.ts':
    "a RETURN flow (S26c-3b): it ends a parcel already off the shelf and moves the counters through `shadowReturn` (which SHIPs a still-reserved parcel first), pinned below",
  'src/app/api/orders/route.ts':
    "creates a new order on the shelf (not shipped, no waybill): nothing is off the shelf yet, and the order's hold is written by the reserver (`shadowHold`)",
  'src/lib/analytics.ts':
    "a filter or a read: the fact appears in a WHERE fragment, a type or a sample, never as a value written to an order",
  'src/lib/batching-guard.ts':
    "a filter or a read: the fact appears in a WHERE fragment, a type or a sample, never as a value written to an order",
  'src/lib/commission-candidates.ts':
    "a filter or a read: the fact appears in a WHERE fragment (`awaitingFor`, the commission accrual's question — F-07), never as a value written to an order",
  'src/lib/confirmation-center/replay/memory-db.ts':
    "the replay's in-memory test database: column defaults of a sample order, not a write to a real one",
  'src/lib/confirmation-center/rules-engine/pull-proof-world.ts':
    "a proof world of the rules engine (fixtures), not a write to a real order",
  'src/lib/confirmation-queue.ts':
    "a filter or a read: the fact appears in a WHERE fragment, a type or a sample, never as a value written to an order",
  'src/lib/couriers/dispatch.ts':
    "its raw UPDATE sets `courier_send_started_at` only; the three facts appear in its WHERE (the claim of a send), so the shelf does not move",
  'src/lib/customer-on-the-line.ts':
    "a filter or a read: the fact appears in a WHERE fragment, a type or a sample, never as a value written to an order",
  'src/lib/handover-takes.ts':
    "a filter or a read: the fact appears in a WHERE fragment, a type or a sample, never as a value written to an order",
  'src/lib/order-editable.ts':
    "a filter or a read: the fact appears in a WHERE fragment, a type or a sample, never as a value written to an order",
  'src/lib/order-migration.ts':
    "imports a historical order (S26c-3c ruled: it is born SHIPPED and reserves through `reserveOrderLines`, which the shadow mirrors, so the counters follow the legacy shelf one for one; a 'Legacy import' order holds nothing and moves nothing — pinned in `scripts/erp/shadow-release-shipped.test.ts`; ERP-S26c-9)",
  'src/lib/order-state.ts':
    "a filter or a read: the fact appears in a WHERE fragment, a type or a sample, never as a value written to an order",
  'src/lib/parcel-swap-events.ts':
    "an announcement to the installed apps (a payload), not a write to an order",
  'src/lib/parcel-swap.ts':
    "the swap flow (S26c-3c): its box Y is given away by a status this function writes: its units leave the counters through `releaseOrderLines` (whole box) or `shadowHold` (partial box), both UNSHIP + RELEASE; the delivery it records through `consumeOrderStock` is of the NEW order X′ (RESERVE, SHIP, DELIVER). Pinned in `scripts/erp/shadow-release-shipped.test.ts`",
  'src/lib/partial-delivery.ts':
    "a DELIVERY flow (S26c-3a): it ends a parcel already off the shelf and records the delivery through `consumeOrderStock`, which calls `shadowDeliver` (itself asking `shadowShelf` first); its returns half is S26c-3b",
  'src/lib/public-order.ts':
    "creates a new order on the shelf (not shipped, no waybill): nothing is off the shelf yet, and the order's hold is written by the reserver (`shadowHold`)",
  'src/lib/replacement-order.ts':
    "the replacement / swap flow (S26c-3c): it reshapes boxes and makes orders that are delivered at birth: the holds it lets go of go through `releaseOrderLines` (UNSHIP + RELEASE) and the order born delivered is reserved by `reserveOrderLines` and delivered by `consumeOrderStock` (`shadowDeliver`); pinned in `scripts/erp/shadow-release-shipped.test.ts`",
  'src/lib/return-no-answer-pile.ts':
    "a filter or a read: the fact appears in a WHERE fragment, a type or a sample, never as a value written to an order",
  'src/lib/return-receipt.ts':
    "a RETURN flow (S26c-3b): it ends a parcel already off the shelf and moves the counters through `shadowReturn` (which SHIPs a still-reserved parcel first), pinned below",
  'src/lib/returns-from-courier.ts':
    "a filter or a read: the fact appears in a WHERE fragment, a type or a sample, never as a value written to an order",
  'src/lib/shipment-cancel.ts':
    "builds the data a cancel writes (`leavesTheShipment`, `leavesTheTrolley`); the writers that spread it are in `order-cancel.ts`, which calls shadowShelf",
  'src/lib/statement-close.ts':
    "a DELIVERY flow (S26c-3a): it ends a parcel already off the shelf and records the delivery through `consumeOrderStock`, which calls `shadowDeliver` (itself asking `shadowShelf` first); its returns half is S26c-3b",
  'src/lib/telegram/order-creation.ts':
    "creates a new order on the shelf (not shipped, no waybill): nothing is off the shelf yet, and the order's hold is written by the reserver (`shadowHold`)",
  'src/lib/twins-follow-the-pull.ts':
    "a filter or a read: the fact appears in a WHERE fragment, a type or a sample, never as a value written to an order",
  'src/lib/v1/order-intake.ts':
    "creates a new order on the shelf (not shipped, no waybill): nothing is off the shelf yet, and the order's hold is written by the reserver (`shadowHold`)",
  'src/lib/whatsapp/bot/sandbox-door.ts':
    "the bot's sandbox sample order, never stored",
  'src/lib/winback-creator.ts':
    "creates a new order on the shelf (not shipped, no waybill): nothing is off the shelf yet, and the order's hold is written by the reserver (`shadowHold`)",
  'src/lib/winback-filters.ts':
    "a filter or a read: the fact appears in a WHERE fragment, a type or a sample, never as a value written to an order",
  'src/lib/winback-private-list.ts':
    "a filter or a read: the fact appears in a WHERE fragment, a type or a sample, never as a value written to an order",
};

const CALLS = /\bshadowShelf(All)?\(/;

describe('the writers of labelPrintedAt, shippedAt and shippingStatus', () => {
  const found = detected();

  it('finds the writers it should (the reading is not empty)', () => {
    expect(found.length).toBeGreaterThan(10);
    for (const must of ['src/app/api/ops/labels/printed/route.ts', 'src/lib/couriers/apply-event.ts', 'src/lib/order-cancel.ts']) expect(found).toContain(must);
  });

  it('every one calls shadowShelf, or is listed with the reason it does not', () => {
    const lonely = found.filter((f) => !CALLS.test(readFileSync(join(ROOT, f), 'utf8')) && !EXEMPT[f]);
    expect(lonely, 'ملف بيكتب حقول «طلع من الرف» ولا بينادي shadowShelf ولا إلو سبب مكتوب بـEXEMPT').toEqual([]);
  });

  it('a listed exemption is still a writer (a stale entry is deleted), and does not call it (a file that calls it is not exempt)', () => {
    for (const [f, why] of Object.entries(EXEMPT)) {
      expect(why.length, f).toBeGreaterThan(20);
      expect(found, `${f} ما عاد يكتب هالحقول — شيله من EXEMPT`).toContain(f);
      expect(CALLS.test(readFileSync(join(ROOT, f), 'utf8')), `${f} بينادي shadowShelf — شيله من EXEMPT`).toBe(false);
    }
  });
  it('the one door of a delivery calls the delivery follower BEFORE it clears the holds (S26c-3a)', () => {
    const src = readFileSync(join(ROOT, 'src', 'lib', 'stock-consumption.ts'), 'utf8');
    const at = src.search(/^ {2}await shadowDeliver\(tx, input\.orderId\);/m); // a line of code, not a comment
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(src.indexOf('The reservation has served its purpose'));
    // every caller of the legacy delivery goes through it: no door draws a delivery's stock down on its own
    expect(src.match(/export async function consumeOrderStock/g)).toHaveLength(1);
  });
  it('both doors that end a parcel without a delivery call the return follower BEFORE they clear the holds / close the order (S26c-3b)', () => {
    const receipt = readFileSync(join(ROOT, 'src', 'lib', 'return-receipt.ts'), 'utf8');
    // PR-5: inside `if (!keepHold) {` (a parcel counted empty that still holds its units tells the counters nothing) and the flag is «a loss found», not «completing».
    const call = receipt.search(/^ {4,6}await shadowReturn\(tx, order\.id, \{ sound: receivedQty, receiverWarehouseId: receiver, completing: foundAfterLoss \}\);/m);
    expect(call).toBeGreaterThan(0);
    expect(call).toBeLessThan(receipt.search(/^ {4,6}await tx\.orderItem\.updateMany\(\{ where: \{ orderId: order\.id, reservedQty: \{ gt: 0 \} \}, data: \{ reservedQty: 0 \} \}\);/m));
    const writeOff = readFileSync(join(ROOT, 'src', 'app', 'api', 'ops', 'tracking', 'write-off', 'route.ts'), 'utf8');
    const w = writeOff.search(/^ {6}await shadowReturn\(tx, order\.id, \{ sound: 0 \}\);/m);
    expect(w).toBeGreaterThan(0);
    expect(w).toBeLessThan(writeOff.search(/shippingStatus: 'RETURNED'/));
    // every writer of a return receipt is one of these two, or the parcel swap (S26c-3c), or the test copy's neutraliser (a script that never runs on a live order)
    const writers = ['src', 'scripts']
      .flatMap((d) => [...files(join(ROOT, d))])
      .filter((f) => /returnReceipt\.(create|createMany|update|updateMany|upsert)\(/.test(readFileSync(f, 'utf8')))
      .map((f) => f.slice(ROOT.length + 1).split('\\').join('/'))
      .sort();
    // 13/12: the correction of a received return (matching fix 4) corrects the receipt's counts in place — it is a writer; it refuses SHADOW countries.
    // And `return-fee.ts`, which writes ONLY the receipt's fee columns (`courierFeeCharged`, `courierFeeAmount`) when a statement states the company's
    // return fee — never a count, never the shelf, so it has no stock follower to call.
    expect(writers).toEqual(['scripts/erp/neutralise-test-copy.ts', 'src/app/api/ops/tracking/write-off/route.ts', 'src/lib/matching-force.ts', 'src/lib/parcel-swap.ts', 'src/lib/return-fee.ts', 'src/lib/return-receipt-correction.ts', 'src/lib/return-receipt.ts']);
  });

  it('PR-6: the counter follows the HANDOVER press, not the waybill print', () => {
    const shelf = readFileSync(join(ROOT, 'src', 'lib', 'erp', 'shadow-shelf.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    // the follower asks the courier's question, never the waybill's, in both of its reads (one order, a press of many)
    expect(shelf.match(/handedToCourierWhere\(\)/g)).toHaveLength(2);
    expect(shelf).not.toContain('offTheShelfWhere');
    // the plan the counters are compared with asks the same question (they moved together)
    const plan = readFileSync(join(ROOT, 'src', 'lib', 'erp', 'backfill.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(plan).toContain('handedToCourier(');
    expect(plan).not.toContain('offTheShelfWhere');
    expect(plan).not.toContain('labelPrintedAt');
    // the handover press stamps `shippedAt` and THEN brings the counters to it, in the same transaction
    const press = readFileSync(join(ROOT, 'src', 'app', 'api', 'shipping-batches', '[id]', 'route.ts'), 'utf8');
    const stamp = press.search(/data: \{ shippingStatus: 'SHIPPED', shippedAt: new Date\(\)/);
    const follow = press.search(/^\s*await shadowShelfAll\(tx, members\.map\(\(m\) => m\.id\)\);/m);
    expect(stamp).toBeGreaterThan(0);
    expect(follow).toBeGreaterThan(stamp);
    // the label press still calls the follower (this guard lists it) but never writes the courier's facts: printing alone cannot SHIP
    const label = readFileSync(join(ROOT, 'src', 'app', 'api', 'ops', 'labels', 'printed', 'route.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(label).toMatch(/shadowShelfAll\(tx, printable\)/);
    expect(label).toContain('data: { labelPrintedAt: new Date() }');
    expect(label).not.toMatch(/shippedAt/);
    expect(label).not.toMatch(/data: \{[^}]*shippingStatus/);
  });
});
