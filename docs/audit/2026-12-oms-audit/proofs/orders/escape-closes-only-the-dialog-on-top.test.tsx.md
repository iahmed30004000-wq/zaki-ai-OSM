# escape-closes-only-the-dialog-on-top.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-015** — one Escape closes the form on top AND the order window; closing the window (X, scrim, Escape) drops every draft without a question

```tsx
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React, { useState } from 'react';
import { Modal } from '@/components/ui/Modal';

/**
 * orders-09 — ONE «Escape» CLOSES ONE DIALOG: THE ONE ON TOP.
 *
 * The order window (`OrderDetailModal`) is a `Modal`, and the forms it opens are `Modal`s too: «تأكيد الطلب» / «العميل رفض»
 * / «تأجيل» (`ConfirmationActions.tsx:542`), «بيانات التتبع» and the three shipping forms (`ShippingSection.tsx:408-496`),
 * «الألوان الحقيقية» (`OrderPieceCorrection.tsx:209`), «طلبات العميل السابقة», and every `useAsk` / `useConfirm` question
 * (`Confirm.tsx:152`). Each open `Modal` puts its own `keydown` listener on `window` (`Modal.tsx:145`) and calls its own
 * `onClose` on Escape (`Modal.tsx:103-104`) with nothing that says «I am not the top one».
 *
 * The shape below is that of the order window with one of its forms open.
 */

afterEach(cleanup);

function OrderWindowWithAForm({ onWindowClosed }: { onWindowClosed: () => void }) {
  const [windowOpen, setWindowOpen] = useState(true);
  const [formOpen, setFormOpen] = useState(true);
  return (
    <Modal
      isOpen={windowOpen}
      onClose={() => {
        setWindowOpen(false);
        onWindowClosed();
      }}
      title="تفاصيل الطلب"
    >
      <input aria-label="سعر السطر" defaultValue="55" />
      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title="تأكيد الطلب">
        <textarea aria-label="ملاحظة" />
      </Modal>
    </Modal>
  );
}

describe('Escape with a form open inside the order window', () => {
  it('closes the form and leaves the order window (and whatever is typed in its cards) open', async () => {
    const user = userEvent.setup();
    const onWindowClosed = vi.fn();
    render(<OrderWindowWithAForm onWindowClosed={onWindowClosed} />);
    expect(screen.getByText('تأكيد الطلب')).toBeTruthy();
    expect(screen.getByText('تفاصيل الطلب')).toBeTruthy();

    await user.keyboard('{Escape}');

    // The form on top is gone…
    expect(screen.queryByText('تأكيد الطلب')).toBeNull();
    // …and the window under it is still there, with the draft typed in it.
    expect(onWindowClosed, 'the order window was closed by the same Escape that closed the form on top of it').not.toHaveBeenCalled();
    expect(screen.queryByText('تفاصيل الطلب')).not.toBeNull();
  });
});
```
