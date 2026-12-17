// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { act } from 'react';
import { renderToString } from 'react-dom/server';
import { hydrateRoot } from 'react-dom/client';
import { Watermark } from './Watermark';

/**
 * F-33 · A-116 — NOTHING THAT READS THE CLOCK IS RENDERED ON THE SERVER.
 *
 * The server runs in UTC; a browser in Damascus or Amman is three hours ahead. The watermark printed the local clock in its first
 * render, so the server's HTML said «… 10:31» and the browser's first render said «… 13:31»: React error #418 on every load of every
 * shell page, and the whole server page thrown away. Here the two clocks are the same process at two moments three hours apart —
 * the server renders at one, the browser hydrates at the other — which is exactly what two zones look like to `getHours()`.
 */

const VIEWER = { name: 'أحمد المصري', id: '3f2a1b9c-77d4-4e51-9a02-abc123def456' };
const CLOCK = /\d{4}-\d{2}-\d{2} \d{2}:\d{2}/;

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('the watermark hydrates without a clock', () => {
  it('the server markup holds no time', () => {
    const html = renderToString(<Watermark viewer={VIEWER} />);
    expect(html, 'الخادم رسم الساعة بالعلامة').not.toMatch(CLOCK);
    expect(html).toContain('data-testid="watermark"');
  });

  it('the first client render equals the server’s, whatever the two clocks say — no hydration error', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T10:31:00.000Z'));
    const html = renderToString(<Watermark viewer={VIEWER} />);

    const host = document.createElement('div');
    host.innerHTML = html;
    document.body.appendChild(host);

    // The browser's clock: three hours on, as Damascus is from the server's UTC.
    vi.setSystemTime(new Date('2026-12-10T13:31:00.000Z'));
    const recoverable: unknown[] = [];
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => {
      root = hydrateRoot(host, <Watermark viewer={VIEWER} />, { onRecoverableError: (e) => recoverable.push(e) });
    });
    const hydrationComplaints = consoleError.mock.calls.filter((c) => /hydrat/i.test(String(c[0])));
    consoleError.mockRestore();

    expect(recoverable.map((e) => String(e)), 'خطأ ترطيب: أول رسم للمتصفح غير رسم الخادم').toEqual([]);
    expect(hydrationComplaints).toEqual([]);
    // And the stamp IS written once mounted — the mark still names the moment.
    expect(host.textContent).toMatch(CLOCK);
    await act(async () => root?.unmount());
  });
});
