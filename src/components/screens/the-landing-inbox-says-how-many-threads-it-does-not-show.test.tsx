// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import React from 'react';

/**
 * F-12 · A-124 — D-06 أ, the safest option, built under the owner's standing order of 15/12 to answer open questions with
 * the safest option and continue. A thread with neither a store nor an order is read only by somebody who enters every
 * store; the list answer carries how many the person cannot see (`unplacedThreads`), and the screen says it in one
 * sentence with the way to place them — a number only, never who.
 */

vi.mock('@/context/AppContext', () => ({
  useApp: () => ({ currentUser: { id: 'u1', role: 'MODERATOR', permissions: ['whatsapp.view', 'whatsapp.send'] } }),
}));
vi.mock('@/components/shell/ScreenGuide', () => ({ GuideButton: () => null }));
vi.mock('@/hooks/useLiveRefresh', () => ({ useLiveRefresh: () => {} }));

const answer = { unplacedThreads: 0 };
vi.mock('@/lib/screen-api', async (orig) => {
  const real = await orig<typeof import('@/lib/screen-api')>();
  return {
    ...real,
    screenApi: vi.fn(async (path: string) => {
      if (path.startsWith('/api/landing-chats')) {
        return {
          threads: [{ id: 't1', mode: 'confirm', pageName: 'صفحة تجريبية', pageSlug: null, productName: null, orderNumber: null, orderId: null, customerName: 'زبون تجريبي', customerPhone: null, botPaused: false, unreadCount: 0, lastMessageAt: null, lastMessagePreview: null, createdAt: '2026-12-01T09:00:00.000Z' }],
          nextCursor: null,
          unreadThreads: 0,
          unplacedThreads: answer.unplacedThreads,
        };
      }
      return {};
    }),
  };
});

import { LandingChatsScreen, UNPLACED_AR } from './LandingChatsScreen';

afterEach(cleanup);

describe('«رسائل اللاندينج» — the threads she cannot see', () => {
  it('says how many threads have no store, and how to place them', async () => {
    answer.unplacedThreads = 3;
    render(<LandingChatsScreen />);
    await screen.findByText('زبون تجريبي');
    expect(screen.getByRole('note').textContent).toBe(UNPLACED_AR(3));
    expect(UNPLACED_AR(3)).toBe('في 3 محادثة ما إلها متجر — بتبين لمين بيدخل كل البلدان. اربط مفتاح صفحة الهبوط بمتجر من مفاتيح النظام.');
  });

  it('says nothing when there is none', async () => {
    answer.unplacedThreads = 0;
    render(<LandingChatsScreen />);
    await screen.findByText('زبون تجريبي');
    expect(screen.queryByText(/ما إلها متجر/)).toBeNull();
  });
});
