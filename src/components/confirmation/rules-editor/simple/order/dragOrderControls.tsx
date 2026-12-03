import React from 'react';
import type { OrderControls } from '@/components/confirmation/rules/order-controls';
import { PlanOrder } from './PlanOrder';
import { PullOrder } from './PullOrder';
import { RolesOrder } from './RolesOrder';

/**
 * THE DRAG VERSIONS OF THE THREE ORDERINGS, AS THE CENTRE'S RENDER PROPS (RE3p2) — what `RulesEditorShell` hands to `RulesCenter` so that, with the editor switch ON, the pull order, the
 * order of the cycle and the no-answer plan's attempts are moved by DRAG (pointer, touch, and the keyboard: Space + arrows, or Alt+↑/↓) and no arrow button is drawn. Each one edits the
 * centre's own draft through the centre's own `onChange`, so the one save bar, the server's check and the one save door are the old page's — nothing here fetches or writes.
 * `data-order-block` names the ordering a block is, for whatever has to find it by what it IS.
 */
export const dragOrderControls: OrderControls = {
  pull: ({ settings, canEdit, onChange }) => (
    <div data-order-block="pull">
      <PullOrder settings={settings} canEdit={canEdit} onChange={onChange} />
    </div>
  ),
  roles: ({ desk, seats, canEdit, conflicts, onSeats }) => (
    <div data-order-block="roles">
      <RolesOrder desk={desk} seats={seats} canEdit={canEdit} conflicts={conflicts} onSeats={onSeats} />
    </div>
  ),
  plan: ({ settings, view, conflicts, canEdit, onChange }) => (
    <div data-order-block="plan">
      <PlanOrder settings={settings} view={view} conflicts={conflicts} canEdit={canEdit} onChange={onChange} />
    </div>
  ),
};
