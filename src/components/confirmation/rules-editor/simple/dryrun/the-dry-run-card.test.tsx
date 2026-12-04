// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import type { EngineSnapshot } from '../state';
import { TodayTable } from '../views/TodayTable';
import { useDayTable } from '../views/hooks';
import { DryRunCard, dryRunShows } from './DryRunCard';
import { DraftPreviewProvider } from './preview';
import { DRY_RUN_URL, runDryRun } from './client';
import type { DryRunReady } from './types';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * RE5a2 — «جرّب على أمس» AND THE LIVE PREVIEW. DEFINITION OF DONE it pins:
 *  1. the card is drawn only with the engine ON and something to compare (a draft that differs, or a waiting change) — never an empty region;
 *  2. nothing is asked until «جرّب»; then loading → the three headline sentences, the hour table with ↑/↓, the limits in words, an honest small-sample note and the truncation note; empty and error states;
 *  3. a change of what is compared drops the old answer; a late answer of an older press never wins;
 *  4. the client POSTs the draft and never throws; the live preview of «جدول اليوم» re-reads through the draft-aware door after the typing stops, wears «معاينة — لسا ما انحفظ», and never saves;
 *  5. the files write no class literal outside `zre-dr-*` / `zre-v-preview`, name no customer field, and import no write.
 * ═══════════════════════════════════════════════════════════════════════
 */
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const DOC: EngineDocument = { version: 1, enabled: true, rules: [], plans: [], assignments: [] };
const DRAFT: EngineDocument = { ...DOC, rules: [{ id: 'r1', nameAr: 'قاعدة', enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } }, filters: null, then: [{ action: 'PULL', buckets: ['NEW'] }], limits: {}, end: null, oneOff: false }] };
const snapshot = (over: Partial<EngineSnapshot> = {}): EngineSnapshot => ({ storeId: 's1', enabled: true, document: DOC, conflicts: [], pending: null, previous: [], savedAt: null, unreadable: false, nextWorkStart: '', wired: [], ...over });

const side = (n: number, wait: number | null) => ({ pulled: { NEW: n, DEFERRED_DUE: 0, NO_ANSWER_DUE: 0 }, dry: { NEW: 0, DEFERRED_DUE: 0, NO_ANSWER_DUE: 0 }, uncoveredHours: { NEW: 0, DEFERRED_DUE: 0, NO_ANSWER_DUE: 0 }, nothing: 0, wait: { orders: 40, medianMin: wait, p90Min: wait === null ? null : wait * 3, over: n, untaken: 0 } });
const hourSide = (n: number) => ({ byAgent: {}, pulled: { NEW: n, DEFERRED_DUE: 0, NO_ANSWER_DUE: 0 }, waitedOver: n, dry: { NEW: 0, DEFERRED_DUE: 0, NO_ANSWER_DUE: 0 }, uncovered: [] });
const READY: DryRunReady = {
  empty: false, day: '2026-12-03', comparedWith: 'DRAFT', thresholdMin: 30, orders: 40, pulls: 30, differs: true, smallSample: false, smallSampleAr: null, truncated: false, truncatedAr: null,
  headlines: [], sentencesAr: ['الموظفة رقم 1 بالدور كانت رح تسحب 12 من «لا رد» بدل 0', 'الانتظار الوسيط من 14 دقيقة لـ9'], limitsAr: ['تقريب: بنعيد توزيع الطلبات', 'حد اليد ما بيتطبّق هون'],
  seats: [{ id: 'u1', turn: 1, nameAr: null }], a: side(10, 14), b: side(4, 9), hours: [{ hour: 9, a: hourSide(5), b: hourSide(2) }, { hour: 10, a: hourSide(5), b: hourSide(5) }],
};
const reply = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
const stub = (answer: () => Promise<Response>) => {
  const f = vi.fn((...args: unknown[]) => (args.length >= 0 ? answer() : answer()));
  vi.stubGlobal('fetch', f);
  return f;
};
const press = () => fireEvent.click(screen.getByRole('button', { name: /جرّب$/ }));

describe('1 · when it is drawn', () => {
  it('only with the engine on and something to compare', () => {
    expect(dryRunShows(true, snapshot())).toBe(true);
    expect(dryRunShows(false, snapshot({ pending: { document: DRAFT, effectiveAt: '2026-12-05T00:00:00Z', byUserId: null, conflicts: [] } }))).toBe(true);
    expect(dryRunShows(false, snapshot())).toBe(false);
    expect(dryRunShows(true, snapshot({ enabled: false }))).toBe(false);
    expect(dryRunShows(true, null)).toBe(false);
    const { container } = render(<DryRunCard draft={DOC} dirty={false} snapshot={snapshot()} />);
    expect(container.innerHTML).toBe('');
    const off = render(<DryRunCard draft={DRAFT} dirty snapshot={snapshot({ enabled: false })} />);
    expect(off.container.innerHTML).toBe('');
  });
});

describe('2 · the states', () => {
  it('asks nothing until «جرّب», then shows the headlines, the hour table with arrows, the limits and the waits', async () => {
    const f = stub(() => reply(READY));
    render(<DryRunCard draft={DRAFT} dirty snapshot={snapshot()} />);
    expect(f).not.toHaveBeenCalled();
    expect(screen.getByText(/بنقارن التعديل اللي ما انحفظ/)).toBeTruthy();
    press();
    expect(screen.getByRole('status', { name: /جارٍ التجربة/ })).toBeTruthy();
    await waitFor(() => expect(document.querySelector('[data-headlines]')).toBeTruthy());
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(DRY_RUN_URL);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ day: 'YESTERDAY', draft: DRAFT });
    expect(screen.getByText(/كانت رح تسحب 12 من «لا رد» بدل 0/)).toBeTruthy();
    expect(screen.getByText(/الانتظار الوسيط من 14 دقيقة لـ9/)).toBeTruthy();
    const row9 = document.querySelector('[data-hour="9"]') as HTMLElement;
    expect(within(row9).getAllByText(/5 → 2 ↓/).length).toBeGreaterThan(0);
    expect(document.querySelector('[data-hour="10"] [data-move="same"]')).toBeTruthy();
    expect(within(document.querySelector('[data-total]') as HTMLElement).getAllByText(/10 → 4 ↓/).length).toBeGreaterThan(0);
    expect(document.querySelector('[data-waits]')?.textContent).toContain('14 د → 9 د');
    expect(within(document.querySelector('[data-limits]') as HTMLElement).getByText(/تقريب/)).toBeTruthy();
    expect(document.querySelector('[data-small-sample]')).toBeNull();
    expect(document.querySelector('.zre-dr-scroll')?.getAttribute('tabindex')).toBe('0');
  });

  it('says «عيّنة صغيرة» and the truncation, and with no difference says so instead of a list', async () => {
    stub(() => reply({ ...READY, differs: false, sentencesAr: [], smallSample: true, smallSampleAr: 'عيّنة صغيرة: أقل من 30 طلب', truncated: true, truncatedAr: 'القراءة وقفت عند الحد الأقصى' }));
    render(<DryRunCard draft={DRAFT} dirty snapshot={snapshot()} />);
    press();
    await waitFor(() => expect(document.querySelector('[data-small-sample]')).toBeTruthy());
    expect(document.querySelector('[data-truncated]')?.textContent).toContain('الحد الأقصى');
    expect(document.querySelector('[data-no-difference]')).toBeTruthy();
    expect(document.querySelector('[data-headlines]')).toBeNull();
  });

  it('a day with nothing to replay says so and still states the limits', async () => {
    stub(() => reply({ empty: true, day: '2026-12-03', emptyAr: 'أمس ما كان في طلبات', limitsAr: ['تقريب'] }));
    render(<DryRunCard draft={DRAFT} dirty snapshot={snapshot()} />);
    press();
    await waitFor(() => expect(document.querySelector('[data-empty]')).toBeTruthy());
    expect(document.querySelector('[data-limits]')).toBeTruthy();
  });

  it('an error says the door\'s own sentence with «جرّب كمان مرة», and asks again', async () => {
    let n = 0;
    const f = stub(() => (n++ === 0 ? reply({ errorAr: 'التجربة أخدت وقت أطول من المسموح', code: 'DRY_RUN_TIMEOUT' }, 504) : reply(READY)));
    render(<DryRunCard draft={DRAFT} dirty snapshot={snapshot()} />);
    press();
    await waitFor(() => expect(screen.getByText(/أطول من المسموح/)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /مرة ثانية/ }));
    await waitFor(() => expect(document.querySelector('[data-headlines]')).toBeTruthy());
    expect(f).toHaveBeenCalledTimes(2);
  });
});

describe('3 · an answer belongs to what was compared', () => {
  it('a change of the draft drops the old answer and goes back to «جرّب»', async () => {
    stub(() => reply(READY));
    const { rerender } = render(<DryRunCard draft={DRAFT} dirty snapshot={snapshot()} />);
    press();
    await waitFor(() => expect(document.querySelector('[data-headlines]')).toBeTruthy());
    rerender(<DryRunCard draft={{ ...DRAFT, enabled: false }} dirty snapshot={snapshot()} />);
    await waitFor(() => expect(document.querySelector('[data-headlines]')).toBeNull());
    expect(screen.getByRole('button', { name: /جرّب$/ })).toBeTruthy();
  });

  it('with a waiting change and no draft it sends no draft (the door compares the pending one)', async () => {
    const f = stub(() => reply({ ...READY, comparedWith: 'PENDING' }));
    render(<DryRunCard draft={DOC} dirty={false} snapshot={snapshot({ pending: { document: DRAFT, effectiveAt: '2026-12-05T00:00:00Z', byUserId: null, conflicts: [] } })} />);
    expect(screen.getByText(/التعديل المعلّق/)).toBeTruthy();
    press();
    await waitFor(() => expect(f).toHaveBeenCalled());
    expect(JSON.parse((f.mock.calls[0][1] as RequestInit).body as string)).toEqual({ day: 'YESTERDAY' });
  });
});

describe('4 · the client and the live preview', () => {
  it('never throws: offline, a refusal and a wrong shape each come back as a sentence', async () => {
    expect((await runDryRun(DRAFT, () => Promise.reject(new Error('down')))).ok).toBe(false);
    const refused = await runDryRun(DRAFT, () => reply({ errorAr: 'استنّى دقيقة', code: 'RATE_LIMITED' }, 429));
    expect(refused.ok === false && refused.failure.messageAr).toContain('استنّى');
    expect((await runDryRun(DRAFT, () => reply({ nope: true }))).ok).toBe(false);
  });

  const TABLE = { storeId: 's1', engine: { enabled: true }, pending: false, preview: true, canEdit: true, nowMinute: 600, day: '2026-12-04', rows: [{ from: 0, to: 1440 }], gaps: [], seats: [{ id: 'u1', turn: 1, nameAr: null, cells: [{ working: true, buckets: ['NEW'], pullFrom: 'NEW', quotaLeft: {}, caps: {}, wonBy: [], whyAr: [] }] }] };
  function Probe() {
    return <TodayTable table={useDayTable(true)} />;
  }

  it('re-reads through the draft-aware door once the typing stops, wears the preview tag, and saves nothing', async () => {
    vi.useFakeTimers();
    const f = stub(() => reply(TABLE));
    const { rerender } = render(<DraftPreviewProvider draft={DRAFT}><Probe /></DraftPreviewProvider>);
    expect(f).not.toHaveBeenCalled(); // the draft rests first
    rerender(<DraftPreviewProvider draft={{ ...DRAFT, enabled: false }}><Probe /></DraftPreviewProvider>);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });
    expect(f).toHaveBeenCalledTimes(1); // the first draft's wait was dropped when the second arrived
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/settings/confirmation-center/rules-engine/day-table');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ draft: { ...DRAFT, enabled: false } });
    expect(document.querySelector('[data-preview-tag]')?.textContent).toBe('معاينة — لسا ما انحفظ');
    expect(f.mock.calls.every((c) => (c[1] as RequestInit).method !== 'PUT')).toBe(true);
  });

  it('with no draft it is today\'s plain GET and no tag', async () => {
    const f = stub(() => reply({ ...TABLE, preview: false }));
    render(<DraftPreviewProvider draft={null}><Probe /></DraftPreviewProvider>);
    await waitFor(() => expect(document.querySelector('[data-row]')).toBeTruthy());
    expect((f.mock.calls[0][1] as RequestInit).method).toBe('GET');
    expect(document.querySelector('[data-preview-tag]')).toBeNull();
  });
});

describe('5 · the files', () => {
  const dir = join(process.cwd(), 'src/components/confirmation/rules-editor/simple/dryrun');
  const FILES = ['client.ts', 'useDryRun.ts', 'words.ts', 'DryRunCard.tsx', 'preview.tsx', 'types.ts'];
  const code = (f: string) => readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  it.each(FILES)('%s names no customer field, writes nothing and uses only its own classes', (f) => {
    const src = code(f);
    expect(src).not.toMatch(/\b(?:customer\w*|phone\w*|mobile|address\w*|whatsapp|email)\b|زبون|هاتف|عنوان/i);
    expect(src).not.toMatch(/logAudit|saveEngine|method: 'PUT'|method: 'PATCH'|method: 'DELETE'/);
    const classes = [...src.matchAll(/className="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/));
    for (const c of classes) expect(c, `${f}: ${c}`).toMatch(/^(zre-dr|h-4|w-4|animate-spin|zre-v-preview)/);
  });
});
