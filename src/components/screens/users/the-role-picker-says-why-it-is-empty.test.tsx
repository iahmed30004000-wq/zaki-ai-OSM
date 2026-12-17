// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «موظف جديد» AND «تغيير الدور» SAY WHY THE ROLE PICKER IS EMPTY (A-128, F-47).
 *
 * The roles door answers a holder of `users.create` / `users.edit` with a short list (id + name). When it still
 * refuses — a 403 — the two dialogs used to turn it into an empty list with no word: «ناقص: الدور» and a dead button.
 * They now say the door's own reason beside the picker. And the short list (no flag, no count) draws a picker with
 * the names, and no «undefined صلاحية فعّالة».
 * ═══════════════════════════════════════════════════════════════════════
 */

const h = vi.hoisted(() => ({
  app: { value: {} as Record<string, unknown> },
  roles: { status: 200, body: {} as Record<string, unknown> },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/admin/users/u2',
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({ id: 'u2' }),
}));
vi.mock('next/link', () => ({ default: ({ children }: { children: React.ReactNode }) => <span>{children}</span> }));
vi.mock('@/context/AppContext', () => ({ useApp: () => h.app.value }));
vi.mock('@/hooks/useMayOpen', () => ({ useMayOpen: () => () => true }));
vi.mock('@/components/ui/Confirm', () => ({ useConfirm: () => vi.fn(async () => true), useTell: () => vi.fn() }));
vi.mock('@/components/ui/Toast', () => ({
  useToast: () => ({ show: vi.fn(), push: vi.fn(), done: vi.fn(), failed: vi.fn(), success: vi.fn(), error: vi.fn() }),
}));
vi.mock('@/components/performance/ScoreCard', () => ({ ScoreCard: () => null }));
vi.mock('@/components/screens/users/UserShift', () => ({ UserShift: () => null }));
vi.mock('@/components/screens/users/UserSalary', () => ({ UserSalary: () => null }));
vi.mock('@/components/screens/users/UserAccessSections', () => ({ UserGeoAccessSection: () => null, UserPhoneField: () => null }));
vi.mock('@/components/screens/users/UserCommissionCurrency', () => ({ UserCommissionCurrency: () => null }));

import { CreateUserModal } from './CreateUserModal';
import { UserDetailScreen } from '../UserDetailScreen';

const REFUSAL = 'لا تملك صلاحية «عرض الأدوار والصلاحيات». اطلبها من مدير النظام إن كانت من عملك.';
const STAFF = {
  id: 'u2', name: 'موظّفة تأكيد', email: 'staff@example.test', role: 'CONFIRMATION_AGENT', status: 'ACTIVE', phone: null,
  createdAt: '2026-09-01T08:00:00.000Z', lastLoginAt: null, totpEnabledAt: null, workload: { assigned: 0, claimed: 0, created: 0 },
};

const answer = (body: unknown, status = 200) => ({ ok: status < 300, status, json: async () => body });

beforeEach(() => {
  h.roles = { status: 200, body: { roles: [] } };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const url = String(input);
      if (url === '/api/roles') return answer(h.roles.body, h.roles.status);
      if (url === '/api/geo/countries') return answer({ countries: [] });
      if (url.endsWith('/profile')) return answer(STAFF);
      if (url === '/api/users/u2/permissions') return answer({ user: STAFF, role: { id: 'r1', name: 'موظف تأكيد' }, permissionsVersion: 1, roleGrants: {}, overrides: [], effective: { fullAccess: false, grants: {} }, denied: [] });
      return answer({});
    })
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const signedIn = (...permissions: string[]) => {
  h.app.value = { currentUser: { id: 'me', name: 'الموارد', role: 'CUSTOM', permissions, status: 'ACTIVE' }, t: { cancel: 'إلغاء' }, locale: 'ar', isRtl: true };
};

describe('«موظف جديد»', () => {
  it('a 403 from the roles door is said beside the picker, in the door\'s own words', async () => {
    signedIn('users.view', 'users.create');
    h.roles = { status: 403, body: { error: 'Forbidden: missing required permission roles.view', errorAr: REFUSAL } };
    render(<CreateUserModal isOpen onClose={vi.fn()} onCreated={vi.fn()} />);
    const said = await screen.findByText(/قائمة الأدوار لا تُفتح لك/);
    expect(said.textContent).toContain(REFUSAL);
  });

  it('the short list (id + name) fills the picker, and nothing is said', async () => {
    signedIn('users.view', 'users.create');
    h.roles = { status: 200, body: { roles: [{ id: 'r1', name: 'مسؤول المخزن' }, { id: 'r0', name: 'SUPER_ADMIN' }], short: true } };
    render(<CreateUserModal isOpen onClose={vi.fn()} onCreated={vi.fn()} />);
    await screen.findByRole('option', { name: 'مسؤول المخزن' });
    // the platform owner's template is still never offered
    expect(screen.queryByRole('option', { name: /SUPER_ADMIN|المدير العام/ })).toBeNull();
    expect(screen.queryByText(/قائمة الأدوار لا تُفتح لك/)).toBeNull();
  });
});

describe('«تغيير الدور» on the employee\'s page', () => {
  it('a 403 from the roles door is said under the picker, which falls back to the named roles', async () => {
    signedIn('users.view', 'users.edit');
    h.roles = { status: 403, body: { error: 'Forbidden: missing required permission roles.view', errorAr: REFUSAL } };
    render(<UserDetailScreen />);
    const said = await screen.findByText(/قائمة أدوار الشركة لا تُفتح لك/);
    expect(said.textContent).toContain(REFUSAL);
  });

  it('the short list draws the names, and no count of keys that was never sent', async () => {
    signedIn('users.view', 'users.edit');
    h.roles = { status: 200, body: { roles: [{ id: 'r1', name: 'CONFIRMATION_AGENT' }, { id: 'r2', name: 'مسؤول المخزن' }], short: true } };
    render(<UserDetailScreen />);
    await screen.findByRole('option', { name: 'مسؤول المخزن' });
    await waitFor(() => expect(document.body.textContent).not.toMatch(/undefined|NaN/));
    expect(screen.queryByText(/قائمة أدوار الشركة لا تُفتح لك/)).toBeNull();
  });
});
