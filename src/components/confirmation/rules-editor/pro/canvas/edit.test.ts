import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyChange, wouldConflict, type EngineChange, type GuardContext } from '@/lib/confirmation-center/rules-engine/guard';
import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import { createHistory, editMany, foldChanges, presentOf, previewMany, type History } from '../history';
import { WORLD_DATE, rngOf, seededWorld, type World } from '../geometry/seeded-world';
import { REFUSALS, planOp, snapDelta, type EditCtx, type EditOp } from './edit';
import { editIntent } from './keyboard';
import { createWeekCache, weekLayoutOf, type CanvasWorld, type WeekLayout } from './world';

/** The guard's judge on a seeded world: its desk, a base that pulls what the world's base pulls, and a fixed instant (nothing reads a clock). */
const contextOf = (w: World): GuardContext => ({
  desk: { timezone: 'UTC', agents: w.seats.map((s, i) => ({ ...s, nameAr: `موظفة تجريبية ${i + 1}` })) },
  base: { ...w.base, pullsPerHour: 10 },
  instant: new Date(`${WORLD_DATE}T09:00:00Z`),
});
const canvasOf = (w: World): CanvasWorld => ({ seats: w.seats, base: w.base, queue: w.queue, runs: w.runs, startDate: WORLD_DATE, timezone: 'UTC' });
const historyOf = (w: World, document: EngineDocument = w.document): History => createHistory({ document, context: contextOf(w) });
const ctxOf = (document: EngineDocument, week: WeekLayout): EditCtx => ({ rules: new Map(document.rules.map((r) => [r.id, r])), document, week });

const OPS = ['MOVE', 'MOVE_LANE', 'RESIZE_FROM', 'RESIZE_TO', 'COPY_TO', 'SPLIT', 'DUPLICATE', 'ALL_DAYS', 'MOVE_DAY', 'UNASSIGN', 'SWITCH_OFF'] as const;

describe('snapping', () => {
  it('a dragged distance lands the start of the block on the grid, and fine mode lands it on five minutes', () => {
    expect(snapDelta(545, 14, 30)).toBe(25); // 545 + 14 = 559 → 570
    expect(snapDelta(540, 14, 30)).toBe(0);
    expect(snapDelta(540, 14, 5)).toBe(15);
  });
});

describe('the preview of a drop is the engine’s own verdict — on 500 seeded drags', () => {
  it('previewMany == the sentence applyMany refuses with (or null), for every op the canvas can make; and, where it is one window or one assignment, the guard’s own `wouldConflict`', () => {
    let ok = 0;
    let refusedByEngine = 0;
    let refusedByPlan = 0;
    let guardCompared = 0;
    const SEEDS = Array.from({ length: 25 }, (_, i) => 7100 + i);
    console.info(`[RE4c2] differential seeds: ${SEEDS[0]}..${SEEDS[SEEDS.length - 1]} × 20 drags each`);
    for (const seed of SEEDS) {
      const w = seededWorld(seed, { rules: 18, seats: 8 });
      const week = weekLayoutOf(w.document, canvasOf(w), 'WEEK', createWeekCache());
      const h = historyOf(w);
      const ctx = ctxOf(w.document, week);
      const r = rngOf(seed);
      if (week.blocks.length === 0) continue;
      for (let j = 0; j < 20; j++) {
        const anchor = r.pick(week.blocks);
        const kind = r.pick(OPS);
        const delta = 30 * (r.int(9) - 4);
        const lane = r.int(week.lanes.length);
        const op: EditOp =
          kind === 'MOVE' ? { kind: 'MOVE', anchor, ruleIds: [anchor.ruleId], delta, toLane: anchor.lane }
          : kind === 'MOVE_LANE' ? { kind: 'MOVE', anchor, ruleIds: [anchor.ruleId], delta: 0, toLane: lane }
          : kind === 'RESIZE_FROM' ? { kind: 'RESIZE', anchor, edge: 'from', delta }
          : kind === 'RESIZE_TO' ? { kind: 'RESIZE', anchor, edge: 'to', delta }
          : kind === 'COPY_TO' ? { kind: 'COPY_TO', anchor, toLane: lane, toDay: r.int(7), delta }
          : kind === 'SPLIT' ? { kind: 'SPLIT', anchor, at: anchor.from + 30 * (1 + r.int(6)) }
          : kind === 'DUPLICATE' ? { kind: 'DUPLICATE', anchor }
          : kind === 'ALL_DAYS' ? { kind: 'ALL_DAYS', anchor }
          : kind === 'MOVE_DAY' ? { kind: 'MOVE_DAY', anchor, toDay: r.int(7) }
          : kind === 'UNASSIGN' ? { kind: 'UNASSIGN', anchor, ruleIds: [anchor.ruleId] }
          : { kind: 'SWITCH_OFF', ruleIds: [anchor.ruleId] };
        const plan = planOp(ctx, op);
        const at = `seed ${seed} drag ${j} ${kind}`;
        if (!plan.ok) {
          refusedByPlan++;
          expect(plan.sentence, at).toMatch(/\S/);
          continue;
        }
        if (plan.changes.length === 0) continue;
        const said = previewMany(h, plan.changes);
        const applied = editMany(h, plan.changes, { at: 0 });
        expect(said, at).toBe(applied.ok ? null : (applied.conflicts[0]?.messageAr ?? null));
        if (!applied.ok) expect(applied.history, at).toBe(h); // refused: the history is the very same object
        if (applied.ok) ok++;
        else refusedByEngine++;
        const only = plan.changes.length === 1 ? plan.changes[0] : null;
        if ((kind === 'MOVE' || kind === 'RESIZE_FROM' || kind === 'RESIZE_TO') && only?.kind === 'EDIT_RULE' && only.patch.when?.kind === 'SCHEDULE' && 'window' in only.patch.when.schedule && only.patch.when.schedule.window) {
          const window = only.patch.when.schedule.window;
          expect(wouldConflict(presentOf(h), { kind: 'MOVE_WINDOW', ruleId: only.ruleId, window }), at).toBe(said);
          guardCompared++;
        }
        if (only?.kind === 'ASSIGN') {
          expect(wouldConflict(presentOf(h), { kind: 'REASSIGN', ruleId: only.ruleId, userIds: only.userIds, roleIds: only.roleIds }), at).toBe(said);
          expect(applyChange(presentOf(h), only).ok, at).toBe(said === null);
          guardCompared++;
        }
      }
    }
    console.info(`[RE4c2] differential: ${ok} accepted · ${refusedByEngine} refused by the engine · ${refusedByPlan} refused by the block's own rules · ${guardCompared} also against wouldConflict`);
    expect(ok + refusedByEngine + refusedByPlan).toBeGreaterThanOrEqual(300);
    expect(ok).toBeGreaterThan(20);
    expect(refusedByPlan).toBeGreaterThan(5);
    expect(guardCompared).toBeGreaterThan(5);
  });

  it('a batch is all or none: the first member the guard refuses refuses the whole batch, and nothing of it is kept', () => {
    const w = seededWorld(7101, { rules: 12, seats: 6 });
    const h = historyOf(w);
    const rules = w.document.rules.filter((r) => r.enabled && !r.locked);
    const switchOffAll: EngineChange[] = rules.map((r) => ({ kind: 'SWITCH_RULE', ruleId: r.id, enabled: false }));
    const bad: EngineChange[] = [...switchOffAll.slice(0, 2), { kind: 'EDIT_RULE', ruleId: 'nobody-has-this', patch: { enabled: false } }];
    const res = foldChanges(presentOf(h), bad);
    const done = editMany(h, bad, { at: 1 });
    expect(done.ok === res.ok).toBe(true);
    if (!done.ok) expect(done.history).toBe(h);
  });
});

describe('what the block’s own rules refuse, in one Arabic sentence each', () => {
  const w = seededWorld(7102, { rules: 24, seats: 8 });
  const week = weekLayoutOf(w.document, canvasOf(w), 'WEEK', createWeekCache());
  const ctx = ctxOf(w.document, week);

  it('a locked rule refuses every edit with the lock’s sentence; nothing is planned', () => {
    const locked = { ...ctx, rules: new Map([...ctx.rules].map(([id, r]) => [id, { ...r, locked: true }])) };
    const anchor = week.blocks[0];
    for (const op of [{ kind: 'MOVE', anchor, ruleIds: [anchor.ruleId], delta: 30, toLane: anchor.lane }, { kind: 'RESIZE', anchor, edge: 'to', delta: 30 }, { kind: 'DUPLICATE', anchor }, { kind: 'SWITCH_OFF', ruleIds: [anchor.ruleId] }] as EditOp[]) {
      expect(planOp(locked, op)).toEqual({ ok: false, sentence: REFUSALS.LOCKED });
    }
  });

  it('the editing keys are Alt+arrows (time, lane), Delete and Ctrl+D — and nothing else is an edit', () => {
    const k = (key: string, over: Record<string, boolean> = {}) => editIntent({ key, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...over });
    expect(k('ArrowRight', { altKey: true })).toEqual({ kind: 'TIME', dir: 1, fine: false });
    expect(k('ArrowLeft', { altKey: true, shiftKey: true })).toEqual({ kind: 'TIME', dir: -1, fine: true });
    expect(k('ArrowDown', { altKey: true })).toEqual({ kind: 'LANE', dir: 1 });
    expect(k('Delete')).toEqual({ kind: 'UNASSIGN' });
    expect(k('d', { ctrlKey: true })).toEqual({ kind: 'DUPLICATE' });
    expect(k('ArrowRight')).toBeNull();
    expect(k('d')).toBeNull();
    expect(k('Delete', { ctrlKey: true })).toBeNull();
  });
});

describe('the editing layer holds no customer and judges nothing itself', () => {
  const dirs = ['pro/canvas', 'pro/taskbar', 'pro/context-menu', 'pro/rail'].map((d) => join(process.cwd(), 'src', 'components', 'confirmation', 'rules-editor', d));
  const files = dirs.flatMap((d) => readdirSync(d).filter((n) => /\.tsx?$/.test(n) && !/\.(test|fixture)\./.test(n)).map((n) => [n, readFileSync(join(d, n), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')] as const));

  it('names no customer field, reads no network, no clock and no storage', () => {
    expect(files.length).toBeGreaterThan(10);
    const customer = /\b(?:customer\w*|phone|phoneNumber\w*|mobile|address\w*|whatsapp|email)\b|زبون|زبائن|هاتف|عنوان|رقم الجوال/i;
    const world = /\bfetch\s*\(|\bDate\.now\s*\(|\bnew Date\s*\(\s*\)|Math\.random\s*\(|\blocalStorage\b|\bsessionStorage\b|\bprocess\.env\b/;
    expect(files.filter(([, src]) => customer.test(src.replace(/data-phone-list/g, ''))).map(([n]) => n)).toEqual([]);
    expect(files.filter(([, src]) => world.test(src)).map(([n]) => n)).toEqual([]);
  });

  it('never calls the checker itself: every verdict is the editor’s `preview` / `apply`, which run the engine’s `applyChange`', () => {
    for (const [n, src] of files) {
      expect(src, n).not.toMatch(/findEngineConflicts\s*\(|\bapplyChange\s*\(|\bwouldConflict\s*\(/);
    }
  });
});
