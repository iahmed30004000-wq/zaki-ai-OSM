import { describe, expect, it } from 'vitest';
import { winbackFlowOn } from './winback-flow-gate';

/**
 * UNTIL THE CONFIRMATION CENTRE'S SWITCH (`agentFlowOn`) IS IN THE TREE, no store's new win-back rules act. Replace this file in the
 * same change that wires `winback-flow-gate.ts` to the real switch.
 */
describe('the win-back flow gate, before the switch is wired', () => {
  it('NEGATIVE: says OFF for every store', async () => {
    expect(await winbackFlowOn('c1', 's1')).toBe(false);
    expect(await winbackFlowOn('c2', 's9')).toBe(false);
  });
});
