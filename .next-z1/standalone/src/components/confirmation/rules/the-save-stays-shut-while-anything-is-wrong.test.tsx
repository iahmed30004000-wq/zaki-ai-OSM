// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

/**
 * «احفظ» is open only when something changed AND the check came back clean: a conflict, a check on its way, a check that failed,
 * nothing changed, or a save in the air each keep it shut. The server judges again at the save; this only mirrors it.
 */
import { SaveBar } from './SaveBar';
import type { CenterConflict } from '@/lib/confirmation-center/conflicts';

const conflict: CenterConflict = { code: 'NO_AGENT_ON_DUTY', section: 'team', scope: { kind: 'GENERAL' }, scopeAr: 'عامة', messageAr: 'ما في موظفة بالدوام.' } as CenterConflict;
const base = { dirty: true, conflicts: [] as CenterConflict[], checking: false, checkFailed: false, busy: false, when: 'NOW' as const, nextWorkStart: '2026-12-01T06:00:00.000Z', error: null, onWhen: vi.fn(), onShow: vi.fn(), onSave: vi.fn(), onDiscard: vi.fn() };
const save = () => screen.queryByRole('button', { name: 'احفظ' }) as HTMLButtonElement | null;

afterEach(cleanup);

describe('«احفظ»', () => {
  it('is enabled only when dirty and clean', () => {
    render(<SaveBar {...base} />);
    expect(save()!.disabled).toBe(false);
    fireEvent.click(save()!);
    expect(base.onSave).toHaveBeenCalledTimes(1);
  });

  it('NEGATIVE: shut while a conflict exists (and the conflict is listed with its scope and «ورجيني»)', () => {
    render(<SaveBar {...base} conflicts={[conflict]} />);
    expect(save()!.disabled).toBe(true);
    expect(screen.getByText('عامة', { exact: false })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'ورجيني' })).toBeTruthy();
  });

  it('NEGATIVE: shut while checking, when the check failed, when nothing changed, and while a save is in the air', () => {
    for (const over of [{ checking: true }, { checkFailed: true }, { dirty: false }, { busy: true }]) {
      const { unmount } = render(<SaveBar {...base} {...over} />);
      const button = save();
      expect(button === null || button.disabled, JSON.stringify(over)).toBe(true);
      unmount();
    }
  });
});
