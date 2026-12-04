// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/hooks/useCan', () => ({ useCan: () => true }));
vi.mock('@/components/shell/ScreenGuide', () => ({ GuideButton: () => null }));
vi.mock('@/components/confirmation/distribution/ModeIndicatorGate', () => ({ ModeIndicatorGate: () => null }));
vi.mock('@/components/confirmation/rules/AgentFlowCard', () => ({ AgentFlowCard: () => null }));
const received = vi.hoisted(() => ({ props: null as null | Record<string, unknown> }));
vi.mock('@/components/confirmation/rules/RulesCenter', () => ({
  RulesCenter: (props: Record<string, unknown>) => {
    received.props = props;
    return <section data-hosted="rules-center" />;
  },
}));

import { RulesEditorShell } from './RulesEditorShell';
import { dragOrderControls } from '../simple/order/dragOrderControls';
import { PARITY_CHECKLIST } from './parity';

/**
 * RE3p2 — THE MOUNTING DECISION. The editor switch ON draws `RulesEditorShell`, and the shell hands `RulesCenter` the drag versions of the three orderings; the switch OFF (or `?classic=1`)
 * draws `ConfirmationRulesScreen`, which hands it nothing — so the old arrow buttons stay byte for byte. The parity labels of the three orderings are printed by the drag versions too.
 */
afterEach(cleanup);
const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

describe('who gives RulesCenter what', () => {
  it('ON: the shell passes `dragOrderControls` — pull, roles and plan', () => {
    render(<RulesEditorShell lines={[]} />);
    expect(received.props?.orderControls).toBe(dragOrderControls);
    expect(Object.keys(dragOrderControls).sort()).toEqual(['plan', 'pull', 'roles']);
  });

  it('OFF: the old screen mounts `<RulesCenter` with no `orderControls`, and nothing else imports the drag versions but the shell', () => {
    expect(read('src/components/screens/ConfirmationRulesScreen.tsx')).not.toMatch(/orderControls|dragOrderControls|rules-editor/);
    expect(read('src/components/confirmation/rules-editor/shell/RulesEditorShell.tsx')).toContain('orderControls={dragOrderControls}');
  });

  it('the old controls are still in the old files (arrow buttons untouched): PullOrderEditor, AgentsColumn, PlanBuilder', () => {
    expect(read('src/components/confirmation/rules/PullOrderEditor.tsx')).toContain('طلّع ${BUCKET_AR[bucket]}');
    expect(read('src/components/confirmation/rules/AgentsColumn.tsx')).toContain('قدّم الدور ${seat.turn}');
    expect(read('src/components/confirmation/rules/plan/PlanBuilder.tsx')).toContain('فوّت المحاولة ${n} لفوق');
  });
});

describe('the parity checklist still finds its labels with the drag versions', () => {
  const DRAG = ['PullOrder.tsx', 'PlanOrder.tsx', 'RolesOrder.tsx'].map((f) => read(`src/components/confirmation/rules-editor/simple/order/${f}`));
  const roleAndPlanAndPull = PARITY_CHECKLIST.filter((p) => ['P08', 'P11', 'P18', 'P19'].includes(p.id));

  it('P18 «رتّبه إنت» and P19 «رجّعها» are printed by the drag versions, as by the old ones', () => {
    expect(DRAG.some((t) => t.includes('رتّبه إنت'))).toBe(true);
    expect(DRAG.some((t) => t.includes('رجّعها'))).toBe(true);
  });

  it('P08 and P11 stay in the roles card (the cards are kept; only the arrows are replaced)', () => {
    for (const item of roleAndPlanAndPull.filter((p) => p.id === 'P08' || p.id === 'P11')) {
      expect(item.files.some((f) => read(f).includes(item.label)), item.id).toBe(true);
    }
  });
});
