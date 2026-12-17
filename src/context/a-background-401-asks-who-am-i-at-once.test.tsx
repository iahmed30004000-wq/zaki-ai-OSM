// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import type { SessionUser } from '@/types/auth';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { AppProvider, useApp } from './AppContext';
import { apiFetch } from '@/lib/api-client';
import { inBackground } from '@/lib/background-request';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * A BACKGROUND READ TOLD «SIGNED OUT» MAKES THE SHELL ASK AT ONCE (A-134, audit F-49).
 *
 * A read nobody pressed for does not navigate on a 401 any more — right while she types, but a tab whose session really
 * ended must not keep orders with customers' names on screen until the next minute or the next press. So the 401 raises
 * an event and the shell asks «who am I» at once, skipping its once-a-minute floor: two 401s there empty the screen and
 * let the server send her to sign in. A session a newer sign-in REPLACED is over for certain: that one goes to the login
 * page that says so.
 * ═══════════════════════════════════════════════════════════════════════
 */

const person = (): SessionUser => ({ id: 'u1', email: 'a@b.c', name: 'سلمى', role: 'MANAGER', status: 'ACTIVE', companyId: 'c1', permissions: ['orders.view'] });
function Who() {
  const { currentUser } = useApp();
  return <span data-testid="who">{currentUser ? currentUser.id : 'nobody'}</span>;
}
const refresh = vi.fn();
const mount = () =>
  render(
    <AppRouterContext.Provider value={{ refresh } as never}>
      <AppProvider initialUser={person()}>
        <Who />
      </AppProvider>
    </AppRouterContext.Provider>
  );

let href = '';
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
let ordersSay: () => Response;
const fetchMock = vi.fn(async (url: string) => (url === '/api/auth/me' ? json(401, { user: null }) : ordersSay()));
const meReads = () => fetchMock.mock.calls.filter(([u]) => u === '/api/auth/me').length;
const slow = { timeout: 6000 };

beforeEach(() => {
  href = '';
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      get href() {
        return href;
      },
      set href(to: string) {
        href = to;
      },
    },
  });
  ordersSay = () => json(401, { error: 'Unauthorized' });
  fetchMock.mockClear();
  refresh.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a background 401', () => {
  it('makes the shell ask «who am I» at once — not a minute later — and two 401s there empty the screen', async () => {
    mount();
    expect(meReads()).toBe(0);
    await act(async () => void (await inBackground(() => apiFetch('/api/orders'))));
    expect(href, 'القراءة الخلفية ودّتها على الدخول بنفسها').toBe('');
    await waitFor(() => expect(screen.getByTestId('who').textContent).toBe('nobody'), slow);
    expect(meReads()).toBe(2);
    expect(refresh, 'الشاشة ما سألت الخادم يقرر').toHaveBeenCalledTimes(1);
  });

  it('several loaders told 401 at once ask once', async () => {
    mount();
    await act(async () => {
      await Promise.all([1, 2, 3].map(() => inBackground(() => apiFetch('/api/orders'))));
    });
    await waitFor(() => expect(screen.getByTestId('who').textContent).toBe('nobody'), slow);
    expect(meReads()).toBe(2);
  });

  it('a session a newer sign-in REPLACED goes to the login page that says so', async () => {
    ordersSay = () => json(401, { error: 'Unauthorized', code: 'SESSION_REPLACED' });
    mount();
    await act(async () => {
      await expect(inBackground(() => apiFetch('/api/orders'))).rejects.toThrow();
    });
    expect(href).toBe('/login?replaced=1');
  });

  it('NEGATIVE: a background 400 «choose the store» raises nothing — the shell is not asked', async () => {
    ordersSay = () => json(400, { code: 'STORE_REQUIRED' });
    mount();
    await act(async () => void (await inBackground(() => apiFetch('/api/orders'))));
    await act(async () => undefined);
    expect(meReads()).toBe(0);
    expect(href).toBe('');
  });
});
