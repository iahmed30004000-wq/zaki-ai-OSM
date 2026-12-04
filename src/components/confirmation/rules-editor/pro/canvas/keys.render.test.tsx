// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import React from 'react';
import { ProEditor } from '../ProEditor';
import { Minimap } from '../minimap/Minimap';
import { CLASH, THREE, WORLD } from './canvas.fixture';
import { WORLD_DATE, seededWorld } from '../geometry/seeded-world';
import { createWeekCache, weekLayoutOf } from './world';
import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import type { CanvasWorld } from './world';

afterEach(cleanup);

const DUPLICATE_KEY = /same key|unique "key"/;

/** Renders the composition and fails on any React duplicate-key complaint. */
function renderQuiet(draft: EngineDocument, world: CanvasWorld) {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    const week = weekLayoutOf(draft, world, 'WEEK', createWeekCache());
    const layout = { date: world.startDate, world: week.world, lanes: week.lanes, rects: week.blocks, maxZ: week.maxZ, unplaced: week.unplaced };
    const vp = { x: 0, y: 0, width: week.world.w, height: week.world.h, zoomX: 1, zoomY: 1 };
    const minimap = <Minimap layout={layout} viewport={vp} width={300} height={80} onViewportChange={() => undefined} />;
    const { container } = render(<ProEditor draft={draft} world={world} canEdit minimap={minimap} />);
    const messages = spy.mock.calls.map((c) => c.map(String).join(' ')).filter((m) => DUPLICATE_KEY.test(m));
    expect(messages).toEqual([]);
    return container;
  } finally {
    spy.mockRestore();
  }
}

describe('no duplicate React key in the pro editor', () => {
  it('fixture worlds (a one-off, a clash)', () => {
    renderQuiet(THREE, WORLD);
    renderQuiet(CLASH, WORLD);
  });

  it('seeded worlds: rules split by working hours, a seat pair holding one rule, the week’s minimap', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const w = seededWorld(seed, { rules: 10, seats: 4 });
      const assignments = w.document.rules.map((r, i) => ({ id: `as${i}`, ruleId: r.id, userIds: [`u${i % 4}`, `u${(i + 1) % 4}`], roleIds: [] }));
      const world = { seats: w.seats, base: w.base, queue: w.queue, runs: w.runs, startDate: WORLD_DATE, timezone: 'UTC' };
      renderQuiet({ ...w.document, enabled: true, assignments }, world);
      cleanup();
    }
  });
});
