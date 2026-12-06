import { describe, expect, it, vi } from 'vitest';

const rows: any[] = [];
vi.mock('./db', () => ({ db: { navArrangement: { findMany: vi.fn(async () => rows) } } }));

import { attachGrants } from './authorization';
import { landingRouteFor } from './nav-arrangement-store';

const keys = ['dashboard.view', 'orders.view', 'confirmation.work', 'confirmation.pull'];
const user = () =>
  attachGrants({ id: 'u1', role: 'CONFIRMATION_AGENT', status: 'ACTIVE', permissions: keys } as any, {
    fullAccess: false,
    grants: Object.fromEntries(keys.map((k) => [k, { scope: 'ALL_COMPANY' }])),
  });

describe('landingRouteFor reads the same stored arrangement the menu is drawn from', () => {
  it('nothing saved → the old answer', async () => {
    rows.length = 0;
    expect(await landingRouteFor(user(), 'c1')).toBe('/dashboard');
  });
  it('the role base with «شغلي» first → «شغلي»', async () => {
    rows.length = 0;
    rows.push({ userId: null, roleId: 'r1', layout: JSON.stringify({ order: ['/confirmation/mine'], hidden: [], pinned: [], groups: ['confirmation'] }) });
    expect(await landingRouteFor(user(), 'c1')).toBe('/confirmation/mine');
  });
  it('her own row beats the role base', async () => {
    rows.length = 0;
    rows.push({ userId: null, roleId: 'r1', layout: JSON.stringify({ order: ['/confirmation/mine'], hidden: [], pinned: [], groups: ['confirmation'] }) });
    rows.push({ userId: 'u1', roleId: null, layout: JSON.stringify({ order: ['/orders'], hidden: [], pinned: [], groups: ['main'] }) });
    expect(await landingRouteFor(user(), 'c1')).toBe('/orders');
  });
});
