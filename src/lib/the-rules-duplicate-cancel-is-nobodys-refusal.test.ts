import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { DUPLICATE_CANCEL_MARK, duplicateCancelNote, notDuplicateCancelLog, notDuplicateCancelled } from './duplicate-cancel';
import { readScorecard } from './agent-scorecard';
import { sampleRejected, systemNumbers } from './eod-report';

/**
 * P7 — THE RULE'S DUPLICATE CANCEL IS NOBODY'S REFUSAL.
 *
 * The cancel `carry-out.ts` writes carries a mark in its status-log note (`duplicate-cancel.ts`). Every reader that counts what a girl refused, or what a moderator lost, asks the log or
 * the order through the two fragments, so the cancel is not counted — and a person's own «مكرر» refusal (no mark) is counted as it always was.
 */

/** A client that answers every read with nothing and remembers the `where` of every `orderStatusLog` read. */
function recorder() {
  const logs: unknown[] = [];
  const model = (name: string) =>
    new Proxy({}, {
      get: (_t, method: string) => async (arg?: { where?: unknown }) => {
        if (name === 'orderStatusLog' && method === 'findMany') logs.push(arg?.where);
        return method === 'count' ? 0 : [];
      },
    });
  const client = new Proxy({}, { get: (_t, name: string) => model(name) });
  return { client: client as never, logs };
}

const mentionsTheMark = (where: unknown): boolean => JSON.stringify(where).includes(DUPLICATE_CANCEL_MARK);
const day = { companyId: 'c1', storeId: 's1', start: new Date('2026-12-01T00:00:00Z'), end: new Date('2026-12-02T00:00:00Z') };

describe('the mark', () => {
  it('the note names the order that stays — a number, nothing of the customer — and starts with the mark', () => {
    const note = duplicateCancelNote('ORD-7');
    expect(note.startsWith(DUPLICATE_CANCEL_MARK)).toBe(true);
    expect(note).toContain('مكرر من طلب #ORD-7');
  });

  it('the log fragment keeps rows with no note (a bare «NOT startsWith» would drop them) and drops the rule\'s own', () => {
    expect(notDuplicateCancelLog).toEqual({ OR: [{ note: null }, { NOT: { note: { startsWith: DUPLICATE_CANCEL_MARK } } }] });
    expect(notDuplicateCancelled).toEqual({ statusLogs: { none: { note: { startsWith: DUPLICATE_CANCEL_MARK } } } });
  });
});

describe('the readers that count refusals read through the fragment', () => {
  it('the scorecard\'s decisions', async () => {
    const { client, logs } = recorder();
    await readScorecard(client, { ...day, grain: 'DAY', calendar: { timezone: 'UTC', workFrom: 0, workTo: 1439, weekendDays: [] } } as never).catch(() => undefined);
    expect(logs.length).toBeGreaterThan(0);
    expect(logs.every(mentionsTheMark)).toBe(true);
  });

  it('the end-of-day numbers and its rejected sample', async () => {
    const { client, logs } = recorder();
    await systemNumbers(client, day).catch(() => undefined);
    await sampleRejected(client, { ...day, countryCode: 'JO', day: '2026-12-01' }).catch(() => undefined);
    expect(logs.length).toBe(2);
    expect(logs.every(mentionsTheMark)).toBe(true);
  });

  it.each([
    ['src/lib/team-performance.ts', 'notDuplicateCancelLog'],
    ['src/lib/shughli/my-day.ts', 'notDuplicateCancelLog'],
    ['src/app/api/orders/confirmation/performance/route.ts', 'notDuplicateCancelLog'],
    ['src/lib/intelligence.ts', 'notDuplicateCancelled'],
  ])('%s asks through %s', (file, fragment) => {
    const text = readFileSync(file, 'utf8');
    expect(text).toContain(`from '${file.startsWith('src/lib/shughli') ? '../' : file.startsWith('src/app') ? '@/lib/' : './'}duplicate-cancel'`);
    expect(text).toContain(fragment);
  });
});

describe('the doors that end orders and the readers of the published feeds are untouched', () => {
  it('the media buyer\'s feed gets no new field (the frozen contract): the duplicate is already told by its rejection_reason code', () => {
    const text = readFileSync('src/lib/v1/attribution.ts', 'utf8');
    expect(text).not.toContain('is_duplicate');
    expect(text).toContain('rejection_reason: reasonCode(o.rejectionReason)');
  });
});

vi.mock('./breathe', () => ({ breatheEvery: () => async () => undefined }));
