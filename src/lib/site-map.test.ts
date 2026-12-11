import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ACTIONS, BUCKETS, EVENTS, FIELDS, OPERATORS, SORT_PIECES } from './confirmation-center/rules-engine/registry';
import { ALL_ROUTES } from './route-registry';

/**
 * THE SITE MAP KEEPS UP (the owner, 11/12/2026): «docs/SITE-MAP.md» is where everybody looks FIRST, before any code — most cases are already built. A PR that wires a new registry entry
 * or adds a screen updates the map in the same PR; this fails when it does not.
 */
const MAP = readFileSync(join(process.cwd(), 'docs/SITE-MAP.md'), 'utf8');

describe('docs/SITE-MAP.md', () => {
  it('stays compact (≤ 400 lines)', () => {
    expect(MAP.split('\n').length).toBeLessThanOrEqual(400);
  });

  it('names every WIRED entry of the rules registry', () => {
    const wired = [...FIELDS, ...BUCKETS, ...OPERATORS, ...SORT_PIECES, ...ACTIONS, ...EVENTS].filter((e) => e.status === 'WIRED').map((e) => e.key);
    expect(wired.length).toBeGreaterThan(100);
    const missing = wired.filter((key) => !MAP.includes(`\`${key}\``));
    expect(missing).toEqual([]);
  });

  it('names every screen of the route registry', () => {
    const paths = (ALL_ROUTES as ReadonlyArray<{ path?: string }>).map((r) => r.path).filter((p): p is string => typeof p === 'string');
    expect(paths.length).toBeGreaterThan(20);
    expect(paths.filter((p) => !MAP.includes(p))).toEqual([]);
  });

  it('marks the switches that exist only through the API', () => {
    expect(MAP).toContain('⚠️ no screen');
  });
});
