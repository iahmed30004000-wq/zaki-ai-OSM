# one-escape-closes-one-dialog.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-015** — one Escape closes the form on top AND the order window; closing the window (X, scrim, Escape) drops every draft without a question

```tsx
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { Modal } from '@/components/ui/Modal';
import { ConfirmProvider, useConfirm } from '@/components/ui/Confirm';

/**
 * AUDIT PROOF (frontend) — ONE ESCAPE, ONE DIALOG.
 *
 * A form dialog asks a question through `useConfirm()` (the shell mounts ONE `ConfirmProvider` around every screen).
 * The question is a second `<Modal>` above the first. Escape on the question must decline the question and nothing
 * else: the form underneath — and what is typed in it — stays.
 *
 * Asserts the CORRECT behaviour, so it fails today.
 */

afterEach(cleanup);

function Form({ onClose, answered }: { onClose: () => void; answered: (v: boolean) => void }) {
  const confirm = useConfirm();
  const [note, setNote] = React.useState('');
  return (
    <Modal isOpen onClose={onClose} title="تعديل طلب">
      <input aria-label="ملاحظة" value={note} onChange={(e) => setNote(e.target.value)} />
      <button type="button" onClick={async () => answered(await confirm({ title: 'حذف السطر؟', tone: 'danger' }))}>
        احذف السطر
      </button>
    </Modal>
  );
}

describe('a question asked from inside a dialog', () => {
  it('Escape declines the question and leaves the dialog underneath open', async () => {
    const onClose = vi.fn();
    const answered = vi.fn();
    render(
      <ConfirmProvider>
        <Form onClose={onClose} answered={answered} />
      </ConfirmProvider>
    );

    fireEvent.change(await screen.findByLabelText('ملاحظة'), { target: { value: 'الزبون طلب تغيير اللون' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'احذف السطر' }));
    });
    // Two dialogs are open now: the form and the question above it.
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(2));

    await act(async () => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });

    // The question was declined …
    await waitFor(() => expect(answered).toHaveBeenCalledWith(false));
    // … and ONLY the question: the form under it was not asked to close.
    expect(onClose).not.toHaveBeenCalled();
  });
});
```
