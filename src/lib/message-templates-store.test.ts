import { describe, expect, it, vi } from 'vitest';

/**
 * F-46 (A-119) — THE TEMPLATES AND THEIR VERSION, decided under the row lock. Pure: the stored values and the moment are parameters.
 * The list stays a bare array (what every build reads); the version is a key beside it, and only that key opens or shuts the
 * «first save with no version» door.
 */

vi.mock('./db', () => ({ db: {} }));

import { DEFAULT_TEMPLATES, templatesChangedBetween, type MessageTemplate } from './message-templates';
import { StaleTemplates, UNREADABLE_VERSION, readTemplateList, readTemplatesVersion, templatesAfterSave } from './message-templates-store';

const tpl = (id: string, over: Partial<MessageTemplate> = {}): MessageTemplate => ({
  id, name: `قالب ${id}`, channel: 'BOTH', body: `نص ${id}`, situation: 'confirmation', lang: 'ar', active: true, ...over,
});
const T0 = Date.parse('2026-12-17T10:00:00.000Z');

describe('reading what is stored', () => {
  it('the list reads as main read it: a non-empty array normalised, anything else the defaults', () => {
    expect(readTemplateList([tpl('a')])).toEqual([tpl('a')]);
    expect(readTemplateList(undefined)).toBe(DEFAULT_TEMPLATES);
    expect(readTemplateList([])).toBe(DEFAULT_TEMPLATES);
    expect(readTemplateList('garbage')).toBe(DEFAULT_TEMPLATES);
    // An item that is not a template is skipped; the readable ones are kept and normalised.
    expect(readTemplateList([null, { id: 'b', body: 'نص' }]).map((t) => [t.id, t.situation, t.active])).toEqual([['b', 'other', true]]);
  });

  it('the version is null only when its key does not exist; an unreadable key still exists', () => {
    expect(readTemplatesVersion(undefined)).toBeNull();
    expect(readTemplatesVersion({ savedAt: '2026-12-17T10:00:00.000Z', byUserId: 'u1' })).toBe('2026-12-17T10:00:00.000Z');
    expect(readTemplatesVersion('broken')).toBe(UNREADABLE_VERSION);
    expect(readTemplatesVersion({ savedAt: 'not a moment' })).toBe(UNREADABLE_VERSION);
  });
});

describe('a save', () => {
  it('with no version is accepted while there is no version key, and writes one', () => {
    const next = templatesAfterSave(undefined, { templates: [tpl('a')], version: null, byUserId: 'u1' }, T0);
    expect(next).toEqual({ templates: [tpl('a')], version: { savedAt: new Date(T0).toISOString(), byUserId: 'u1' } });
  });

  it('built on another version throws StaleTemplates carrying the stored one', () => {
    const first = templatesAfterSave(undefined, { templates: [tpl('a')], version: null, byUserId: 'u1' }, T0);
    try {
      templatesAfterSave(first.version, { templates: [tpl('x')], version: null, byUserId: 'u2' }, T0 + 5);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(StaleTemplates);
      expect((e as StaleTemplates).version).toBe(first.version.savedAt);
    }
  });

  it('gets a version strictly later than the one it replaces, even in the same millisecond', () => {
    const one = templatesAfterSave(undefined, { templates: [tpl('a')], version: null, byUserId: 'u1' }, T0);
    const two = templatesAfterSave(one.version, { templates: [tpl('b')], version: one.version.savedAt, byUserId: 'u1' }, T0);
    expect(two.version.savedAt > one.version.savedAt).toBe(true);
  });

  it('over an unreadable version key: refused with no version, accepted with the word the reader hands out', () => {
    expect(() => templatesAfterSave('broken', { templates: [tpl('a')], version: null, byUserId: 'u1' }, T0)).toThrow(StaleTemplates);
    expect(templatesAfterSave('broken', { templates: [tpl('a')], version: UNREADABLE_VERSION, byUserId: 'u1' }, T0).version.savedAt).toBe(
      new Date(T0).toISOString()
    );
  });
});

describe('what another save changed (templatesChangedBetween)', () => {
  it('names the added, the changed and the removed templates — added and changed in the new order, then the removed', () => {
    const before = [tpl('a'), tpl('b'), tpl('c')];
    const after = [tpl('b', { body: 'نص مختلف' }), tpl('a'), tpl('d')];
    expect(templatesChangedBetween(before, after)).toEqual(['قالب b', 'قالب d', 'قالب c']);
  });

  it('a template with no name is named by its first words, or its id', () => {
    expect(templatesChangedBetween([], [tpl('x', { name: '  ', body: 'أهلاً بك' })])).toEqual(['أهلاً بك']);
    expect(templatesChangedBetween([tpl('y', { name: '', body: ' ' })], [])).toEqual(['y']);
  });

  it('says nothing when nothing changed — the order alone is not a change', () => {
    expect(templatesChangedBetween([tpl('a'), tpl('b')], [tpl('b'), tpl('a')])).toEqual([]);
  });

  it('a switch turned off is a change', () => {
    expect(templatesChangedBetween([tpl('a')], [tpl('a', { active: false })])).toEqual(['قالب a']);
  });
});
