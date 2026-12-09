// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import React from 'react';
import { readFileSync } from 'node:fs';
import { Rows, type Column } from './Rows';

/**
 * «جدول يتّسع لعرضه» (the owner, 8/12, the matching screen) — `stackWide`.
 *
 * Asked for, the columns marked `wide` leave the desk table's row and sit UNDER it, so the table fits its width and never
 * scrolls sideways. Off by default: every other table is exactly what it was. The cards are not touched.
 */
type Row = { id: string; name: string; note: string };
const columns: Column<Row>[] = [
  { key: 'id', label: 'الرقم', primary: true, render: (r) => r.id },
  { key: 'name', label: 'الاسم', render: (r) => r.name },
  { key: 'note', label: 'الملاحظة', wide: true, render: (r) => r.note },
];
const rows: Row[] = [{ id: 'a', name: 'سلمى', note: 'ملاحظة طويلة' }, { id: 'b', name: 'ريما', note: 'ثانية' }];
afterEach(cleanup);

describe('stackWide', () => {
  it('is off unless asked: the table keeps every column in the row and draws no second line', () => {
    const { container } = render(<Rows rows={rows} columns={columns} keyOf={(r) => r.id} />);
    expect(container.querySelectorAll('thead th')).toHaveLength(3);
    expect(container.querySelectorAll('[data-rows-stacked]')).toHaveLength(0);
  });

  it('asked for, the wide column leaves the heading and the row, and sits under every row, spanning it', () => {
    const { container } = render(<Rows rows={rows} columns={columns} keyOf={(r) => r.id} stackWide />);
    expect(Array.from(container.querySelectorAll('thead th')).map((t) => t.textContent)).toEqual(['الرقم', 'الاسم']);
    const under = container.querySelectorAll('tbody [data-rows-stacked]');
    expect(under).toHaveLength(2);
    expect(under[0].textContent).toContain('الملاحظة');
    expect(under[0].textContent).toContain('ملاحظة طويلة');
    expect(under[0].querySelector('td')!.getAttribute('colspan')).toBe('2');
  });

  it('the cards (the phone) are the same with or without it', () => {
    const cards = (stack: boolean) => {
      const r = render(<Rows rows={rows} columns={columns} keyOf={(x) => x.id} stackWide={stack} />);
      const html = (r.container.querySelector('.md\\:hidden') ?? r.container).innerHTML;
      r.unmount();
      return html;
    };
    expect(cards(true)).toBe(cards(false));
  });

  it('the matching screen asks for it and marks its action columns wide', () => {
    const src = readFileSync('src/components/screens/finance/MatchingScreen.tsx', 'utf8');
    expect(src).toMatch(/<Rows[\s\S]*?\bstackWide\b/);
    for (const k of ['partial', 'fix', 'swap', 'link']) {
      expect(src).toMatch(new RegExp(`key: '${k}',\\s*label: '[^']+',\\s*wide: true`));
    }
  });
});
