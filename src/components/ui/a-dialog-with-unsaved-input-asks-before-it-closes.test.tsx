// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { Modal } from '@/components/ui/Modal';
import { ConfirmProvider, useConfirm } from '@/components/ui/Confirm';

/**
 * F-35 — a dialog with unsaved input is not dismissed by accident (A-015, A-133).
 *
 * `dirty` is the caller's word that something typed here is not saved. A press on the dimmed page then does nothing,
 * and Escape or ✕ ask first; a dialog that is not dirty closes exactly as it always did.
 */

afterEach(cleanup);

const backdrop = () => document.querySelector<HTMLElement>('div.fixed.inset-0[aria-hidden="true"]')!;

function Host({ dirty, onClose }: { dirty: boolean; onClose: () => void }) {
  return (
    <ConfirmProvider>
      <Modal isOpen onClose={onClose} dirty={dirty} title="نموذج">
        <input aria-label="حقل" />
      </Modal>
    </ConfirmProvider>
  );
}

describe('a clean dialog', () => {
  it('still closes on Escape, on ✕ and on the backdrop, without a question', async () => {
    const onClose = vi.fn();
    render(<Host dirty={false} onClose={onClose} />);
    await screen.findByRole('dialog');

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'إغلاق' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2));
    fireEvent.click(backdrop());
    expect(onClose).toHaveBeenCalledTimes(3);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });
});

describe('a dialog with unsaved input', () => {
  it('ignores a press on the backdrop', async () => {
    const onClose = vi.fn();
    render(<Host dirty onClose={onClose} />);
    await screen.findByRole('dialog');
    fireEvent.click(backdrop());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it('asks on Escape, and stays when the answer is no', async () => {
    const onClose = vi.fn();
    render(<Host dirty onClose={onClose} />);
    await screen.findByRole('dialog');
    await act(async () => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(2));
    expect(screen.getByText('تسكّر بلا حفظ؟')).toBeTruthy();
    // Escape on the question declines the question — the dialog under it, and what is in it, stays.
    await act(async () => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('asks on ✕, and closes when the answer is yes', async () => {
    const onClose = vi.fn();
    render(<Host dirty onClose={onClose} />);
    await screen.findByRole('dialog');
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'إغلاق' })[0]);
    });
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(2));
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'سكّر' }));
    });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('asks only once however many times Escape is pressed', async () => {
    render(<Host dirty onClose={() => {}} />);
    await screen.findByRole('dialog');
    await act(async () => {
      fireEvent.keyDown(window, { key: 'Escape' });
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    await waitFor(() => expect(screen.getAllByRole('dialog').length).toBeLessThanOrEqual(2));
  });
});

describe('a question asked while another is open', () => {
  it('declines the first one instead of leaving its promise hanging', async () => {
    const answers: boolean[] = [];
    function Asker() {
      const confirm = useConfirm();
      return (
        <button
          type="button"
          onClick={() => {
            void confirm({ title: 'الأولى؟' }).then((v) => answers.push(v));
            void confirm({ title: 'التانية؟' }).then((v) => answers.push(v));
          }}
        >
          اسأل
        </button>
      );
    }
    render(
      <ConfirmProvider>
        <Asker />
      </ConfirmProvider>
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'اسأل' }));
    });
    await waitFor(() => expect(answers).toEqual([false]));
  });
});
