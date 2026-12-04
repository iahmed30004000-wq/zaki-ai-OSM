// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import React, { useReducer } from 'react';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ProEditor, PHONE_QUERY, type ProEditorProps } from './ProEditor';
import { CLASH, THREE, WORLD, checkerSays } from './canvas/canvas.fixture';
import { GUTTER, RULER } from './canvas/Canvas';
import { weekLayoutOf } from './canvas/world';
import { INITIAL_VIEW, reduceView } from './model';
import { RAIL_TOOLS, RAIL_TOOL_IDS, drawnTools, tooltipOf, wiredTools } from './rail/tools';
import { ToolRail } from './rail/ToolRail';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const base: ProEditorProps = { draft: THREE, world: WORLD, canEdit: true };
const plotOf = (c: HTMLElement) => c.querySelector('[data-plot]') as HTMLElement;
const blocksOf = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('[data-block]')];
const press = (el: HTMLElement, x: number, y: number, extra: Record<string, unknown> = {}) => fireEvent.pointerDown(el, { clientX: x, clientY: y, pointerId: 1, ...extra });
const release = (el: HTMLElement, x: number, y: number) => fireEvent.pointerUp(el, { clientX: x, clientY: y, pointerId: 1 });
const live = (c: HTMLElement) => c.querySelector('[data-selection-live]')?.textContent;

/** The screen point at the middle of a block, with jsdom's zero-size layout (the plot starts at 0,0) and the fallback canvas width. */
function centreOf(c: HTMLElement, ruleId: string, lane?: string) {
  const el = blocksOf(c).find((b) => b.dataset.rule === ruleId && (!lane || b.dataset.lane === lane))!;
  const left = parseFloat(el.style.left) + parseFloat(el.style.width) / 2;
  const top = parseFloat(el.style.top) + parseFloat(el.style.height) / 2;
  return { x: left, y: top, el };
}

describe('the canvas draws the engine’s week', () => {
  it('one block per visible layer of the geometry’s layout, in z order (a stronger layer is later in the DOM), each with an aria sentence', () => {
    const { container } = render(<ProEditor {...base} />);
    const week = weekLayoutOf(THREE, WORLD, 'WEEK');
    const drawn = blocksOf(container);
    expect(drawn.length).toBeGreaterThan(0);
    expect(drawn.length).toBeLessThanOrEqual(week.blocks.length);
    const zs = drawn.map((b) => Number(b.dataset.z));
    expect(zs).toEqual([...zs].sort((a, b) => a - b));
    for (const b of drawn) {
      expect(b.getAttribute('aria-label')).toMatch(/^قاعدة r\d( \(عابرة\))? — الموظفة رقم \d — /);
      expect(b.getAttribute('aria-label')).toContain('تسحب');
    }
    expect(new Set(drawn.map((b) => b.dataset.rule))).toEqual(new Set(['r1', 'r2', 'r3']));
  });

  it('colours by bucket, marks the one-off with «عابرة», and shows seat numbers — never names — by default', () => {
    const { container } = render(<ProEditor {...base} />);
    expect(blocksOf(container).find((b) => b.dataset.rule === 'r1')!.dataset.bucket).toBe('NEW');
    expect(blocksOf(container).find((b) => b.dataset.rule === 'r2')!.dataset.bucket).toBe('NO_ANSWER_DUE');
    const oneOff = blocksOf(container).find((b) => b.dataset.rule === 'r3')!;
    expect(oneOff.hasAttribute('data-one-off')).toBe(true);
    expect(oneOff.getAttribute('aria-label')).toContain('عابرة');
    expect(container.textContent).toContain('الموظفة رقم 1');
    expect(container.textContent).toContain('الموظفة رقم 4');
  });

  it('NEGATIVE: names appear only when the caller passes them (the viewer holds users.view)', () => {
    const { container } = render(<ProEditor {...base} />);
    expect(container.textContent).not.toContain('موظفة تجريبية');
    cleanup();
    const named = render(<ProEditor {...base} names={{ u1: 'موظفة تجريبية 1' }} />);
    expect(named.container.textContent).toContain('موظفة تجريبية 1');
    expect(named.container.textContent).toContain('الموظفة رقم 2');
  });

  it('the checker’s conflict lights exactly its blocks red, with the engine’s sentence in the label and on hover', () => {
    const conflicts = checkerSays(CLASH);
    const { container } = render(<ProEditor {...base} draft={CLASH} conflicts={conflicts} />);
    const lit = blocksOf(container).filter((b) => b.dataset.mark === 'ERROR');
    expect(lit.length).toBeGreaterThan(0);
    for (const b of lit) {
      expect(conflicts[0].ruleIds).toContain(b.dataset.rule);
      expect(b.dataset.lane).toBe('u2');
      expect(b.getAttribute('aria-label')).toContain(conflicts[0].messageAr);
    }
    expect(blocksOf(container).filter((b) => b.dataset.mark === undefined).length).toBeGreaterThan(0);
    expect(container.querySelector('[data-lane="u2"][data-mark="ERROR"]')).toBeTruthy();
    const { x, y } = centreOf(container, lit[0].dataset.rule!, 'u2');
    fireEvent.pointerMove(plotOf(container), { clientX: x, clientY: y, pointerId: 1 });
    expect(container.querySelector('[role="tooltip"]')?.textContent).toContain(conflicts[0].messageAr);
  });

  it('a switched-off rule is not a layer: it is a dimmed chip that selects the rule', () => {
    const doc = { ...THREE, rules: THREE.rules.map((r) => (r.id === 'r2' ? { ...r, enabled: false } : r)) };
    const { container } = render(<ProEditor {...base} draft={doc} />);
    expect(blocksOf(container).some((b) => b.dataset.rule === 'r2')).toBe(false);
    const chip = container.querySelector<HTMLElement>('[data-off-rules] [data-rule="r2"]')!;
    expect(chip.hasAttribute('data-off')).toBe(true);
    fireEvent.click(chip);
    expect(live(container)).toContain('قاعدة r2');
  });

  it('no seats: one honest sentence, no canvas', () => {
    const { container } = render(<ProEditor {...base} world={{ ...WORLD, seats: [] }} />);
    expect(container.querySelector('[data-canvas-empty]')?.textContent).toContain('ما في موظفات');
    expect(container.querySelector('[data-plot]')).toBeNull();
  });
});

describe('selecting', () => {
  it('a click on a block selects its rule — through the model’s own reducers — and the live region says so; shift adds; a click on nothing clears; Esc clears', () => {
    const { container } = render(<ProEditor {...base} />);
    const plot = plotOf(container);
    const a = centreOf(container, 'r1', 'u1');
    press(plot, a.x, a.y);
    expect(a.el.getAttribute('aria-pressed')).toBe('true');
    expect(live(container)).toBe('اخترت: قاعدة r1');
    const b = centreOf(container, 'r2', 'u3');
    press(plot, b.x, b.y, { shiftKey: true });
    expect(live(container)).toBe('اخترت 2 قواعد');
    press(plot, b.x, b.y, { shiftKey: true });
    expect(live(container)).toBe('اخترت: قاعدة r1');
    fireEvent.keyDown(container.querySelector('[data-canvas]')!, { key: 'Escape' });
    expect(live(container)).toBe('ما في شي مختار');
    press(plot, a.x, a.y);
    press(plot, 3, 188);
    release(plot, 3, 188);
    expect(live(container)).toBe('ما في شي مختار');
  });

  it('a drag on an empty spot draws a marquee and selects the rules it touches', () => {
    const { container } = render(<ProEditor {...base} />);
    const plot = plotOf(container);
    press(plot, 1, 1);
    fireEvent.pointerMove(plot, { clientX: 900, clientY: 190, pointerId: 1 });
    expect(container.querySelector('[data-marquee]')).toBeTruthy();
    release(plot, 900, 190);
    expect(container.querySelector('[data-marquee]')).toBeNull();
    expect(live(container)).toBe('اخترت 3 قواعد');
  });

  it('keyboard: arrows move the focus and the selection between blocks (one tab stop), Enter selects the focused one', () => {
    const { container } = render(<ProEditor {...base} />);
    const stops = blocksOf(container).filter((b) => b.tabIndex === 0);
    expect(stops).toHaveLength(1);
    stops[0].focus();
    const canvas = container.querySelector('[data-canvas]')!;
    fireEvent.keyDown(stops[0], { key: 'ArrowDown' });
    expect(document.activeElement).not.toBe(stops[0]);
    expect((document.activeElement as HTMLElement).dataset.block).toBeTruthy();
    expect(live(container)).toContain('اخترت');
    const was = live(container);
    fireEvent.keyDown(canvas, { key: 'Escape' });
    fireEvent.click(document.activeElement as HTMLElement);
    expect(live(container)).toBe(was);
  });

  it('a reader without edit rights can still select and look around — and the editor never sends an edit (its dispatch is the view’s alone)', () => {
    const seen: string[] = [];
    function Probe() {
      const [view, dispatch] = useReducer(reduceView, INITIAL_VIEW);
      return (
        <ProEditor
          {...base}
          canEdit={false}
          view={view}
          dispatch={(a) => {
            seen.push(a.type);
            dispatch(a);
          }}
        />
      );
    }
    const { container } = render(<Probe />);
    expect(container.querySelector('[data-pro-editor]')?.hasAttribute('data-read-only')).toBe(true);
    const a = centreOf(container, 'r1', 'u1');
    press(plotOf(container), a.x, a.y);
    expect(live(container)).toBe('اخترت: قاعدة r1');
    expect(seen).toContain('SELECT');
    expect(seen.every((t) => !['EDIT', 'UNDO', 'REDO', 'JUMP', 'MARK_SAVED'].includes(t))).toBe(true);
  });

  it('a parent that owns the view state sees the SAME selection (what RE4d’s Properties panel reads)', () => {
    let latest = INITIAL_VIEW;
    function Parent() {
      const [view, dispatch] = useReducer(reduceView, INITIAL_VIEW);
      latest = view;
      return <ProEditor {...base} view={view} dispatch={dispatch} />;
    }
    const { container } = render(<Parent />);
    const a = centreOf(container, 'r3', 'u1');
    press(plotOf(container), a.x, a.y);
    expect(latest.selection).toEqual([{ kind: 'RULE', id: 'r3' }]);
  });
});

describe('navigating', () => {
  it('the levels are day · week · 2 weeks and «ملاءمة» resets the view; each is a real control', () => {
    const { container } = render(<ProEditor {...base} />);
    const group = screen.getByRole('radiogroup', { name: 'مدى العرض' });
    expect(within(group).getAllByRole('radio').map((r) => r.textContent)).toEqual(['يوم', 'أسبوع', 'أسبوعين']);
    expect(container.querySelectorAll('.zre-cv-day')).toHaveLength(7);
    fireEvent.click(within(group).getByRole('radio', { name: 'يوم' }));
    expect(container.querySelectorAll('.zre-cv-day')).toHaveLength(1);
    fireEvent.click(within(group).getByRole('radio', { name: 'أسبوعين' }));
    expect(container.querySelectorAll('.zre-cv-day').length).toBeGreaterThan(7);
    fireEvent.click(container.querySelector('[data-fit]')!);
    expect(container.querySelectorAll('.zre-cv-day').length).toBeGreaterThan(7);
  });

  it('the hand tool pans (the blocks move by the pixels dragged once zoomed in), the zoom tool zooms, the wheel with ctrl zooms, + and − zoom', () => {
    const { container } = render(<ProEditor {...base} />);
    const plot = plotOf(container);
    const width = () => parseFloat(blocksOf(container)[0].style.width);
    const w0 = width();
    fireEvent.click(container.querySelector('[data-tool="zoom"]')!);
    press(plot, 400, 40);
    release(plot, 400, 40);
    expect(width()).toBeGreaterThan(w0);
    fireEvent.keyDown(container.querySelector('[data-canvas]')!, { key: '-' });
    expect(width()).toBeCloseTo(w0, 5);
    fireEvent.keyDown(container.querySelector('[data-canvas]')!, { key: '+' });
    const w1 = width();
    fireEvent.wheel(plot, { deltaY: -300, ctrlKey: true, clientX: 300, clientY: 20 });
    expect(width()).toBeGreaterThan(w1);
    fireEvent.click(container.querySelector('[data-tool="hand"]')!);
    const left0 = parseFloat(blocksOf(container)[0].style.left);
    press(plot, 500, 40);
    fireEvent.pointerMove(plot, { clientX: 470, clientY: 40, pointerId: 1 });
    release(plot, 470, 40);
    expect(parseFloat(blocksOf(container)[0].style.left)).toBeLessThan(left0);
  });
});

describe('the tool rail', () => {
  it('draws ONLY the wired tools — اختيار · يد · تكبير — each with its shortcut in the tooltip; the three of RE4c2 are not drawn', () => {
    const { container } = render(<ProEditor {...base} />);
    const rail = container.querySelector('[data-tool-rail]')!;
    const tools = [...rail.querySelectorAll<HTMLElement>('[data-tool]')];
    expect(tools.map((t) => t.dataset.tool)).toEqual(['select', 'hand', 'zoom']);
    expect(tools.map((t) => t.getAttribute('aria-label'))).toEqual(['اختيار (V)', 'يد (H)', 'تكبير (Z)']);
    for (const t of tools) expect(t.title).toContain(`(${t.getAttribute('aria-keyshortcuts')})`);
    for (const word of ['سحب/تحريك', 'قصّ الوقت', 'نسخ ختم']) expect(container.textContent).not.toContain(word);
    expect(container.querySelector('[data-tool="move"], [data-tool="cut"], [data-tool="stamp"]')).toBeNull();
  });

  it('the registry is typed, has all seven tools and `wired` decides what is drawn (a tool flipped to wired appears; with none wired no rail exists)', () => {
    expect(RAIL_TOOLS.map((t) => t.id)).toEqual([...RAIL_TOOL_IDS]);
    expect(wiredTools().map((t) => t.id)).toEqual(['select', 'move', 'draw', 'cut', 'stamp', 'hand', 'zoom']);
    expect(drawnTools(RAIL_TOOLS, false).map((t) => t.id)).toEqual(['select', 'hand', 'zoom']);
    expect(drawnTools(RAIL_TOOLS, true).map((t) => t.id)).toEqual(['select', 'move', 'draw', 'cut', 'stamp', 'hand', 'zoom']);
    const move = RAIL_TOOLS.find((t) => t.id === 'move')!;
    expect(tooltipOf(move)).toBe('سحب/تحريك (M)');
    const none = render(<ToolRail active="select" onChange={() => undefined} tools={RAIL_TOOLS.map((t) => ({ ...t, wired: false }))} />);
    expect(none.container.querySelector('[data-tool-rail]')).toBeNull();
  });

  it('the one-letter shortcuts V · H · Z switch the tool, and only a wired one (M does nothing); typing in a field does not switch it', () => {
    const { container } = render(<ProEditor {...base} />);
    const section = container.querySelector('[data-pro-editor]')!;
    const pressed = () => container.querySelector('[data-tool-rail] [aria-pressed="true"]')?.getAttribute('data-tool');
    expect(pressed()).toBe('select');
    fireEvent.keyDown(section, { key: 'h' });
    expect(pressed()).toBe('hand');
    fireEvent.keyDown(section, { key: 'Z' });
    expect(pressed()).toBe('zoom');
    fireEvent.keyDown(section, { key: 'm' });
    expect(pressed()).toBe('zoom');
    fireEvent.keyDown(section, { key: 'v' });
    expect(pressed()).toBe('select');
    const input = document.createElement('input');
    section.appendChild(input);
    fireEvent.keyDown(input, { key: 'h' });
    expect(pressed()).toBe('select');
  });
});

describe('the container’s regions', () => {
  it('NEGATIVE: with nothing mounted no region exists; filled, each lands in its own named region', () => {
    const { container } = render(<ProEditor {...base} />);
    expect(container.querySelectorAll('[data-slot]')).toHaveLength(0);
    cleanup();
    const filled = render(<ProEditor {...base} panels={<i data-p />} minimap={<i data-m />} saveBar={<i data-s />} />);
    expect([...filled.container.querySelectorAll('[data-slot]')].map((e) => e.getAttribute('data-slot')).sort()).toEqual(['proMinimap', 'proPanels', 'proSaveBar']);
  });
});

describe('the phone', () => {
  const phone = () =>
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === PHONE_QUERY, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));

  it('lanes become stacked cards: a card per seat, her rules as rows; no canvas, no rail; a row selects the rule', () => {
    phone();
    const { container } = render(<ProEditor {...base} />);
    expect(container.querySelector('[data-plot]')).toBeNull();
    expect(container.querySelector('[data-tool-rail]')).toBeNull();
    const cards = [...container.querySelectorAll('[data-phone-list] > li')];
    expect(cards).toHaveLength(4);
    expect(cards[0].textContent).toContain('الموظفة رقم 1');
    expect([...cards[0].querySelectorAll<HTMLElement>('[data-rule]')].map((r) => r.dataset.rule)).toEqual(['r1', 'r3']);
    expect(cards[3].textContent).toContain('ما إلها قواعد');
    fireEvent.click(cards[1].querySelector('[data-rule="r2"]')!);
    expect(cards[1].querySelector('[data-rule="r2"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(cards[0].querySelector('[data-rule="r1"]')!.getAttribute('aria-pressed')).toBe('false');
  });

  it('the rows carry the one-off and the conflict sentence; names stay hidden without users.view', () => {
    phone();
    const conflicts = checkerSays(CLASH);
    const { container } = render(<ProEditor {...base} draft={CLASH} conflicts={conflicts} />);
    expect(container.textContent).toContain('عابرة');
    expect(container.textContent).toContain(conflicts[0].messageAr);
    expect(container.textContent).not.toContain('موظفة تجريبية 1');
  });
});

describe('what the sources may and may not hold', () => {
  const dirs = ['canvas', 'rail'];
  const here = join(process.cwd(), 'src/components/confirmation/rules-editor/pro');
  const files = [...dirs.flatMap((d) => readdirSync(join(here, d)).map((f) => `${d}/${f}`)), 'ProEditor.tsx'].filter((f) => /\.tsx?$/.test(f) && !/\.test\.|fixture/.test(f));
  const source = (f: string) => readFileSync(join(here, f), 'utf8');

  it('PRIVACY: no customer field is named anywhere in the canvas, the rail or the container', () => {
    expect(files.length).toBeGreaterThan(8);
    for (const f of files) expect(source(f), f).not.toMatch(/customerName|customerPhone|phoneNumber|msisdn|\baddress\b|\bwhatsapp\b|recipient|shippingAddress|customer\./i);
  });

  it('no `any`, no disabled lint rule, no TODO, no network call', () => {
    for (const f of files) {
      const s = source(f);
      expect(s, f).not.toMatch(/:\s*any\b|\bas any\b|eslint-disable|TODO|FIXME|\bfetch\(/);
    }
  });

  it('only the editor’s own stylesheet is used: no other css is imported by the pieces of RE4c', () => {
    for (const f of files) expect(source(f), f).not.toMatch(/import\s+['"][^'"]+\.css['"]/);
  });

  it('GUTTER and RULER are what the layout reserves', () => {
    expect(GUTTER).toBeGreaterThan(0);
    expect(RULER).toBeGreaterThan(0);
  });
});

describe('RL-A — the layout contract', () => {
  const sizes = (width: number, height: number) => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ width, height, x: 0, y: 0, top: 0, left: 0, right: width, bottom: height, toJSON: () => ({}) }));
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(height);
  };
  afterEach(() => vi.restoreAllMocks());

  it('exactly ONE zoom control: one range bar, one «ملاءمة», one percent field with its value beside its label', () => {
    const { container } = render(<ProEditor {...base} />);
    expect(container.querySelectorAll('[data-view="zoom-field"]')).toHaveLength(1);
    expect(screen.getAllByRole('radiogroup', { name: 'مدى العرض' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'ملاءمة' })).toHaveLength(1);
    expect(container.querySelectorAll('[data-fit]')).toHaveLength(1);
    const percent = container.querySelector<HTMLInputElement>('[data-percent]')!;
    expect(percent.value).toBe('100');
    expect(percent.closest('label')!.textContent).toContain('نسبة التقريب');
  });

  it('the plot takes the measured body height and the measured width — no fixed pixel world', () => {
    sizes(900, 480);
    const { container } = render(<ProEditor {...base} />);
    const plot = plotOf(container);
    expect(plot.style.height).toBe('480px');
    expect(parseFloat(plot.style.width)).toBe(900 - GUTTER);
    const days = [...container.querySelectorAll<HTMLElement>('.zre-cv-day')];
    expect(days).toHaveLength(7);
    for (const d of days) expect(parseFloat(d.style.width)).toBeGreaterThanOrEqual(100);
  });

  it('on a canvas too narrow for 7 × 100 px the week is wider than the plot (it scrolls inside the canvas) and «ملاءمة» keeps every day at 100 px', () => {
    sizes(700, 400);
    const { container } = render(<ProEditor {...base} />);
    const plotW = 700 - GUTTER;
    const days = [...container.querySelectorAll<HTMLElement>('.zre-cv-day')];
    for (const d of days) expect(parseFloat(d.style.width)).toBeCloseTo(100, 6);
    expect(7 * 100).toBeGreaterThan(plotW);
    fireEvent.click(container.querySelector('[data-fit]')!);
    for (const d of [...container.querySelectorAll<HTMLElement>('.zre-cv-day')]) expect(parseFloat(d.style.width)).toBeCloseTo(100, 6);
  });

  it('every seat on the desk is a visible ROW with her label — even with no rules at all; no sentence replaces the rows, and no hint without a library rule', () => {
    const { container } = render(<ProEditor {...base} draft={{ ...THREE, rules: [], assignments: [] }} />);
    expect(container.querySelectorAll('[data-lane-row]')).toHaveLength(4);
    expect(container.textContent).toContain('الموظفة رقم 3');
    expect(container.querySelector('[data-canvas-empty]')).toBeNull();
    expect(container.querySelector('[data-canvas-hint]')).toBeNull();
    expect(container.textContent).not.toContain('ما في قواعد على هالموظفات');
  });

  it('seats with rules in the library but none on the canvas: the rows stay and ONE hint line points at the library (it promises no drop yet)', () => {
    const { container } = render(<ProEditor {...base} draft={{ ...THREE, assignments: [] }} />);
    expect(container.querySelectorAll('[data-lane-row]')).toHaveLength(4);
    const hint = container.querySelector('[data-canvas-hint]')!;
    expect(hint.textContent).toBe('افتحي «المكتبة» وعيّني قاعدة');
    expect(hint.textContent).not.toMatch(/اسحب/);
  });

  it('the frame\'s class contract: the editor is a column that gives the canvas the remaining height (stage → canvas → body flex), the plot is not clipped to a fixed height', () => {
    const css = readFileSync(join(process.cwd(), 'src/components/confirmation/rules-editor/shell/rules-editor.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = (sel: string): string => css.match(new RegExp(`(?:^|\\n)${sel.replace(/[.[\]]/g, '\\$&')}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
    for (const sel of ['.zre-pro', '.zre-pro-mount', '.zre-pro-stage', '.zre-cv']) expect(rule(sel), sel).toMatch(/min-height:\s*0/);
    expect(rule('.zre-pro-stage')).toMatch(/flex-direction:\s*column/);
    expect(rule('.zre-cv')).toMatch(/flex:\s*1 1 auto/);
    expect(rule('.zre-cv-body')).toMatch(/flex:\s*1 1 auto/);
    expect(rule('.zre-pro-main')).toMatch(/align-items:\s*stretch/);
  });
});
