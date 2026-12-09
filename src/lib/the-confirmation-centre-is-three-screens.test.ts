import { describe, expect, it } from 'vitest';
import { ALL_ROUTES, NAV, findRoute } from '@/lib/route-registry';

/**
 * P6a — the confirmation centre is THREE screens: «شغلي» (hers, the first pill), the supervisor's pills («المراقبة»: the queue, the
 * distribution board, follow-up, issues) and «محرر القواعد» (a tab of «الإدارة»). Names and places only: not one address, key or gate moved,
 * and the menu is still nine lines (the owner's ruling of 18/11).
 */
describe('P6a · «شغلي», «المراقبة», «محرر القواعد»', () => {
  const pathsOf = (key: string) => NAV.find((g) => g.key === key)!.routes.map((r) => r.path);

  it('«شغلي» is the first pill of «التأكيد», on the keys it always held', () => {
    expect(NAV.find((g) => g.key === 'confirmation')!.routes[0].path).toBe('/confirmation/mine');
    expect(findRoute('/confirmation/mine')!.label).toBe('شغلي');
    expect(findRoute('/confirmation/mine')!.permissions).toEqual(['confirmation.work', 'confirmation.pull']);
  });

  it('the rules editor is a tab of «الإدارة», off the confirmation hub, on the same key and the same address', () => {
    const r = findRoute('/confirmation/rules')!;
    expect(r.label).toBe('محرر القواعد');
    expect(r.permissions).toEqual(['confirmation.rules_view']);
    expect(pathsOf('admin')).toContain('/confirmation/rules');
    expect(pathsOf('confirmation')).not.toContain('/confirmation/rules');
  });

  it('the supervisor pills stay where they were, on the supervisor keys', () => {
    for (const p of ['/confirmation/queue', '/confirmation/distribution', '/confirmation/follow-up']) {
      expect(pathsOf('confirmation'), p).toContain(p);
      expect(findRoute(p)!.permissions, p).toEqual(['confirmation.supervise']);
    }
  });

  it('nothing was added or lost: nine lines, sixty-four screens', () => {
    expect(NAV).toHaveLength(9);
    expect(ALL_ROUTES).toHaveLength(64);
  });
});
