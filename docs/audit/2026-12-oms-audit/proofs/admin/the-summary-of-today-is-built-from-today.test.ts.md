# the-summary-of-today-is-built-from-today.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-113** — «ملخّص اليوم» is the last 90 days of every store, with different currencies added together, and is sent to the model as «لليوم»

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * admin-05 — «ملخّص اليوم» IS BUILT FROM TODAY'S FIGURES.
 *
 * The screen says «ملخّص اليوم (date)» (AssistantScreen.tsx:191), the AI
 * settings say of this assistant «يُبنى من أرقام اليوم فقط» (ai-prompts.ts:69)
 * and the prompt tells the model «هذه أرقام أداء المتجر المحقّقة لليوم»
 * (ai.ts:101). The door (`POST /api/ai/daily-summary`) reads
 * `getCompanyAnalytics({ companyId, storeId: null }, { period: 'all' })` — and
 * «الكل» is the last 90 days (analytics.ts:165-171, MAX_WINDOW_DAYS).
 *
 * So the model is handed ninety days of revenue, orders and profit and asked to
 * describe today, and the row is saved as today's.
 */

const { seen } = vi.hoisted(() => ({ seen: [] as unknown[][] }));

vi.mock('@/lib/db', () => {
  const db = { aiDailySummary: { upsert: vi.fn(async (a: { create: unknown }) => a.create), findUnique: vi.fn(), findFirst: vi.fn() } };
  return { db, default: db };
});
vi.mock('@/lib/ai-rate', () => ({ tooManyAiCalls: () => null }));
vi.mock('@/lib/geo-context', () => ({
  requireContext: vi.fn(async () => ({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1' })),
  seesAllCountries: () => true,
}));
vi.mock('@/lib/authorization', () => ({ can: () => true, requirePermission: vi.fn(async () => ({ id: 'u1' })) }));
vi.mock('@/lib/ai', () => ({
  generateAiBusinessAnalysis: vi.fn(async () => ({ summary: 'نص', observations: [], risks: [], recommendations: [] })),
}));
vi.mock('@/lib/analytics', async (orig) => ({
  ...(await orig<typeof import('@/lib/analytics')>()),
  getCompanyAnalytics: vi.fn(async (...a: unknown[]) => {
    seen.push(a);
    return { aiContext: { total_orders: 0, revenue: 0, net_profit: 0 } };
  }),
}));

import { POST } from '@/app/api/ai/daily-summary/route';

beforeEach(() => {
  seen.length = 0;
});

describe('«أعد توليد الملخّص»', () => {
  it('reads a window of one day, not the ninety days of «الكل»', async () => {
    const res = await POST();
    expect(res.status).toBe(200);
    expect(seen).toHaveLength(1);

    const [, filter, window] = seen[0] as [unknown, Record<string, string>, { start?: Date; end?: Date } | undefined];
    const { getDateRange } = await vi.importActual<typeof import('@/lib/analytics')>('@/lib/analytics');
    const w = window && window.start && window.end ? window : getDateRange(filter as never);
    const hours = (w.end!.getTime() - w.start!.getTime()) / 3_600_000;

    expect(
      hours,
      `«ملخّص اليوم» قُرئ من نافذة طولها ${Math.round(hours / 24)} يوماً (period=${String(filter?.period)})`
    ).toBeLessThanOrEqual(24.01);
  });
});
```
