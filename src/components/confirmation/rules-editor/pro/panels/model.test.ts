import { describe, expect, it } from 'vitest';
import { INITIAL_VIEW, PANEL_IDS, reduceView } from '../model';
import { BLEND_OPTIONS, blendChange, conflictTarget, endChange, focusOf, formChange, layerGroups, movePanelAmongDrawn, planOrderChange, removeWhoChange, roleLabel, rulesOfSeat, userLabel, validityChange } from './model';
import { PEOPLE_HIDDEN, PEOPLE_NAMES, rule, seededDoc } from './world.fixture';

describe('layers', () => {
  it('every rule is a row, grouped by plan in the plan’s own order; the rules of no plan come last', () => {
    const doc = { ...seededDoc(), rules: [...seededDoc().rules, rule('rx', 'قاعدة برّا')] };
    const groups = layerGroups(doc);
    expect(groups.map((g) => g.titleAr)).toEqual(['خطة الصباح', 'خارج الخطط']);
    expect(groups[0].rows.map((r) => r.ruleId)).toEqual(['ra', 'rb', 'rc']);
    expect(groups[1].rows.map((r) => r.ruleId)).toEqual(['rx']);
    expect(groups[0].rows[2]).toMatchObject({ locked: true, buckets: ['DEFERRED_DUE'], hasPull: true, none: false });
  });

  it('with no plan at all there is one group of every rule; with no rule, none', () => {
    const doc = { ...seededDoc(), plans: [] };
    expect(layerGroups(doc)).toHaveLength(1);
    expect(layerGroups({ ...doc, rules: [] })).toEqual([]);
  });

  it('a rule that sits in two plans is two rows with two keys', () => {
    const doc = { ...seededDoc(), plans: [...seededDoc().plans, { id: 'p2', nameAr: 'خطة ثانية', enabled: false, ruleIds: ['ra'] }] };
    const keys = layerGroups(doc).flatMap((g) => g.rows.map((r) => r.key));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('the four blend modes are the engine’s, in Arabic', () => {
    expect(BLEND_OPTIONS.map((o) => o.labelAr)).toEqual(['يستبدل', 'يضيف', 'يقيّد', 'يرتّب']);
    expect(blendChange('ra', 'RESTRICT')).toEqual({ kind: 'EDIT_RULE', ruleId: 'ra', patch: { blend: 'RESTRICT' } });
  });

  it('a plan reorder is the engine’s SET_PLAN with the one rule moved; nothing moves = null', () => {
    const doc = seededDoc();
    expect(planOrderChange(doc, 'p1', 0, 2)).toEqual({ kind: 'SET_PLAN', plan: { ...doc.plans[0], ruleIds: ['rb', 'rc', 'ra'] } });
    expect(planOrderChange(doc, 'p1', 1, 1)).toBeNull();
    expect(planOrderChange(doc, 'p1', 0, 9)).toBeNull();
    expect(planOrderChange(doc, 'nope', 0, 1)).toBeNull();
  });
});

describe('properties through the builder’s form model', () => {
  const ra = seededDoc().rules[0];
  it('a form action becomes an EDIT_RULE of exactly the keys it moved; a no-op is null', () => {
    expect(formChange(ra, { type: 'NAME', nameAr: 'اسم جديد' })).toEqual({ kind: 'EDIT_RULE', ruleId: 'ra', patch: { nameAr: 'اسم جديد' } });
    expect(formChange(ra, { type: 'NAME', nameAr: ra.nameAr })).toBeNull();
    const day = formChange(ra, { type: 'DAY', day: 5 });
    expect(day).toMatchObject({ patch: { when: { schedule: { weekdays: [1, 2, 3, 4, 5] } } } });
    expect(Object.keys((day as { patch: object }).patch)).toEqual(['when']);
  });

  it('«بلا» is the form’s own NONE: the stack becomes none and the pull keeps its buckets', () => {
    const c = formChange(ra, { type: 'NONE', none: true });
    expect(c).toMatchObject({ kind: 'EDIT_RULE', patch: { then: [{ action: 'PULL', buckets: ['NEW'], stack: { none: true, pieces: [] } }] } });
  });

  it('the end condition sets and clears one field and keeps the others; all cleared = no end', () => {
    const one = { ...ra, oneOff: true, end: { durationMinutes: 60, count: 5 } };
    expect(endChange(one, 'count', undefined)).toEqual({ kind: 'EDIT_RULE', ruleId: 'ra', patch: { end: { durationMinutes: 60 } } });
    expect(endChange({ ...one, end: { count: 5 } }, 'count', '')).toMatchObject({ patch: { end: null } });
    expect(endChange(one, 'durationMinutes', 90)).toMatchObject({ patch: { end: { durationMinutes: 90, count: 5 } } });
  });

  it('a validity window exists only for a rule that runs between two dates', () => {
    expect(validityChange(ra, '2026-12-01', '2026-12-05')).toBeNull();
    const ranged = rule('rr', 'مدى', { when: { kind: 'SCHEDULE', schedule: { kind: 'RANGE', from: '2026-12-01', to: '2026-12-02' } } });
    expect(validityChange(ranged, '2026-12-03', '2026-12-09')).toMatchObject({ patch: { when: { schedule: { kind: 'RANGE', from: '2026-12-03', to: '2026-12-09' } } } });
  });

  it('removing a person: one of two is an ASSIGN; the last one is a RESTORE without the assignment; someone not there = null', () => {
    const doc = seededDoc();
    expect(removeWhoChange(doc, undefined, 'ra', { userId: 'u1' })).toEqual({ kind: 'ASSIGN', ruleId: 'ra', userIds: ['u2'], roleIds: [] });
    const one = { ...doc, assignments: [{ id: 'as-ra', ruleId: 'ra', userIds: ['u2'], roleIds: [] }] };
    expect(removeWhoChange(one, undefined, 'ra', { userId: 'u2' })).toMatchObject({ kind: 'RESTORE', document: { assignments: [] } });
    expect(removeWhoChange(doc, undefined, 'ra', { userId: 'u9' })).toBeNull();
    expect(removeWhoChange(doc, undefined, 'rb', { userId: 'u1' })).toBeNull();
  });

  it('the selection decides what the panel is about: the last item; an assignment is its rule; a layer is a seat; a vanished rule is nothing', () => {
    const doc = seededDoc();
    expect(focusOf(doc, [])).toEqual({ kind: 'NONE' });
    expect(focusOf(doc, [{ kind: 'RULE', id: 'ra' }, { kind: 'RULE', id: 'rb' }])).toMatchObject({ kind: 'RULE', rule: { id: 'rb' } });
    expect(focusOf(doc, [{ kind: 'ASSIGNMENT', id: 'as-ra' }])).toMatchObject({ kind: 'RULE', rule: { id: 'ra' } });
    expect(focusOf(doc, [{ kind: 'LAYER', id: 'u1' }])).toEqual({ kind: 'SEAT', seatId: 'u1' });
    expect(focusOf(doc, [{ kind: 'RULE', id: 'gone' }])).toEqual({ kind: 'NONE' });
    expect(rulesOfSeat(doc, 'u1').map((r) => r.id)).toEqual(['ra']);
  });

  it('a person is named only when the viewer may read names', () => {
    expect(userLabel(PEOPLE_NAMES, 'u1')).toBe('موظفة تجريبية 1');
    expect(userLabel(PEOPLE_HIDDEN, 'u1')).toBe('الموظفة رقم 1');
    expect(userLabel(undefined, 'u1')).toBe('موظفة');
    expect(roleLabel(PEOPLE_HIDDEN, 'x')).toBe('دور');
  });
});

describe('conflicts and the dock', () => {
  it('a click selects the first rule the sentence names, else the first girl, else nothing', () => {
    expect(conflictTarget({ ruleIds: ['ra', 'rb'], agentIds: ['u1'] })).toEqual({ kind: 'RULE', id: 'ra' });
    expect(conflictTarget({ ruleIds: [], agentIds: ['u1'] })).toEqual({ kind: 'LAYER', id: 'u1' });
    expect(conflictTarget({ ruleIds: [], agentIds: [] })).toBeNull();
  });

  it('a panel moved among the drawn ones: the ones not drawn keep their places and their order', () => {
    let v = reduceView(INITIAL_VIEW, { type: 'SET_PANEL_OPEN', panel: 'CONFLICTS', open: false });
    v = reduceView(v, { type: 'SET_PANEL_OPEN', panel: 'HEATMAP', open: true });
    const drawn = v.panels.filter((p) => p.open).map((p) => p.id);
    expect(drawn).toEqual(['INSPECTOR', 'LAYERS', 'HEATMAP']);
    const moved = movePanelAmongDrawn(v.panels, drawn, 1, 2);
    expect(moved).toEqual({ panel: 'LAYERS', toIndex: 5 });
    const after = reduceView(v, { type: 'MOVE_PANEL', panel: 'LAYERS', toIndex: 5 }).panels.map((p) => p.id);
    expect(after).toEqual(['INSPECTOR', 'CONFLICTS', 'HISTORY', 'MINIMAP', 'HEATMAP', 'LAYERS', 'LIBRARY']);
    expect(after.filter((id) => !drawn.includes(id))).toEqual(['CONFLICTS', 'HISTORY', 'MINIMAP', 'LIBRARY']);
    expect(movePanelAmongDrawn(v.panels, drawn, 1, 1)).toBeNull();
    expect(movePanelAmongDrawn(v.panels, drawn, 0, 9)).toBeNull();
  });

  it('there is a panel id for «السجل»', () => {
    expect(PANEL_IDS).toContain('HISTORY');
  });
});
