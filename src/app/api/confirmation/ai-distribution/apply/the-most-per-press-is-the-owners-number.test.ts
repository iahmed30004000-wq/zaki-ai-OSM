import { beforeEach, describe, expect, it, vi } from 'vitest';

/** «أرقام اللعبة» — `aiApplyMax`: unset, 41 ids are refused (the old 40); set to 60, the same 41 go through. */
const { settings, applyAiDecisions } = vi.hoisted(() => ({
  settings: { doc: {} as Record<string, unknown> },
  applyAiDecisions: vi.fn(async (_input: unknown, ids: string[]) => ids.map((id) => ({ id, ok: true, code: null, errorAr: null }))),
}));

vi.mock('@/lib/db', () => ({ db: { company: { findUnique: async () => ({ settings: JSON.stringify(settings.doc) }) } } }));
vi.mock('@/lib/geo-context', () => ({ requireContext: async () => ({ user: { id: 'u' }, companyId: 'ap1', storeId: 's', country: { timezone: 'UTC' } }) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => ({ id: 'u' }) }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ allowed: true }) }));
vi.mock('@/lib/confirmation-center/ai-apply', () => ({ applyAiDecisions }));
vi.mock('@/lib/confirmation-center/ai-view', () => ({ readAiView: async () => ({}) }));

import { POST } from './route';
import { forgetGameNumbers } from '@/lib/game-numbers-store';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `c${String(i).padStart(24, '0')}`);
const post = (n: number) => POST(new Request('http://x', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: ids(n) }) }));

beforeEach(() => {
  forgetGameNumbers('ap1');
  applyAiDecisions.mockClear();
});

describe('the most suggestions per press', () => {
  it('unset: 40 pass, 41 are refused', async () => {
    settings.doc = {};
    expect((await post(40)).status).toBe(200);
    forgetGameNumbers('ap1');
    expect((await post(41)).status).toBe(400);
  });

  it('set to 60: 41 pass', async () => {
    settings.doc = { gameNumbers: { aiApplyMax: 60 } };
    expect((await post(41)).status).toBe(200);
    expect(applyAiDecisions).toHaveBeenCalledTimes(1);
  });
});
