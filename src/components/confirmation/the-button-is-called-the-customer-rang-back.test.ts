import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * DEFINITION OF DONE (Part 1, 8/12) — «الزبون على الخط» is now «الزبون رجع رن» wherever the girl or the supervisor READS it: the button and its take («خده — الزبون رجع رن»), the scorecard column,
 * the desk-readiness label, the refusal sentences and the weekly card. NOT touched: the new-order form's «الزبون على الخط — أكّده الآن» checkbox (`CreateOrderModal.tsx`) — a different meaning (the order
 * was just typed while the customer is on the phone). Pinned from the files so a copy of the old name cannot come back.
 */
const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');
const NEW = 'الزبون رجع رن';
const OLD = /الزبون (على|ع) الخط/;
/** The strings of a file: what is between quotes or JSX text, comments dropped. */
const code = (rel: string) => read(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('the button and its words', () => {
  it('the card’s button, its heading and its take say «الزبون رجع رن»', () => {
    const t = code('src/components/confirmation/CustomerOnTheLine.tsx');
    expect(t).toContain('خده — الزبون رجع رن');
    expect(t).toContain(`aria-label="${NEW}"`);
    expect(t).not.toMatch(OLD);
  });
  it('the scorecard column is «الزبون رجع رن»', () => {
    const t = code('src/components/performance/AgentScorecard.tsx');
    expect(t).toContain(`label: '${NEW}'`);
    expect(t).not.toMatch(OLD);
  });
  it.each(['src/lib/rule-fired.ts', 'src/lib/desk-readiness.ts', 'src/lib/weekly-measures.ts', 'src/lib/agent-scorecard.ts'])('%s names it by the new name only', (f) => {
    expect(code(f)).not.toMatch(OLD);
  });
  it('NEGATIVE: the new-order form keeps «الزبون على الخط — أكّده الآن» — another meaning, not renamed', () => {
    expect(read('src/components/orders/CreateOrderModal.tsx')).toContain('الزبون على الخط — أكّده الآن');
  });
});
