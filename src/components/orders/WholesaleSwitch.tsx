'use client';

import React, { useEffect, useState } from 'react';
import { Switch } from '@/components/ui/Switch';
import { apiJson } from '@/lib/api-client';
import { useConfirm } from '@/components/ui/Confirm';
import { useAppOptional } from '@/context/AppContext';
import { userCan } from '@/lib/can';

/**
 * «زبون جملة» — THE SWITCH ON THE CUSTOMER'S CARD (P6b; the door is P7b's `PUT /api/customers/[id]/duplicates-exempt`).
 *
 * A wholesale buyer who orders the same product twice is not a duplicate: while this is on, the duplicates rule decides nothing about his orders (the seven doors and
 * «جرّب على أمس» alike). Nothing else about the customer or his orders changes. It belongs to the duplicates rule, not to the customer's file, so it is drawn only for whoever
 * holds `confirmation.rules_edit` — the door's own key — and for nobody else it asks nothing and shows nothing. The switch shows what the server says (no optimistic flip): it reads the
 * state once, and a press is one request. Turning it ON asks first, in one sentence, because it silences a rule; turning it off is plain.
 */
interface State {
  exempt: boolean;
}

export function WholesaleSwitch({ customerId }: { customerId: string }) {
  const user = useAppOptional()?.currentUser ?? null;
  const allowed = userCan(user, 'confirmation.rules_edit');
  const confirm = useConfirm();
  const [state, setState] = useState<State | null>(null);

  useEffect(() => {
    if (!allowed) return;
    let live = true;
    apiJson<State>(`/api/customers/${customerId}/duplicates-exempt`)
      .then((a) => {
        if (live) setState(typeof a?.exempt === 'boolean' ? { exempt: a.exempt } : null);
      })
      .catch(() => {
        if (live) setState(null);
      });
    return () => {
      live = false;
    };
  }, [allowed, customerId]);

  if (!allowed || !state) return null;

  async function change(next: boolean) {
    if (next) {
      const ok = await confirm({
        title: 'زبون جملة',
        body: 'قاعدة المكرر ما رح تقرر شي عن طلبات هالزبون (ولا بتجربة أمس). الطلبات نفسها ما بتتغيّر.',
        confirmLabel: 'علّمه جملة',
      });
      if (!ok) return;
    }
    const a = await apiJson<State>(`/api/customers/${customerId}/duplicates-exempt`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ exempt: next }),
    });
    setState({ exempt: a.exempt === true });
  }

  return (
    <div className="sm:col-span-2" data-wholesale-switch>
      <Switch
        checked={state.exempt}
        onChange={change}
        label="زبون جملة"
        hint="قاعدة المكرر ما بتقرر عن طلباته"
        failureText="تعذّر الحفظ، حاول مرة ثانية"
      />
    </div>
  );
}
