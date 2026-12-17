import { describe, expect, it, vi } from 'vitest';

/**
 * F-46 (A-119) — THE TEMPLATES DOCUMENT, decided under the row lock. Pure: the stored value and the moment are parameters.
 */

vi.mock('./db', () => ({ db: {} }));

import { DEFAULT_TEMPLATES, type MessageTemplate } from './message-templates';
import { KEEP_TEMPLATE_VERSIONS, StaleTemplates, readStoredTemplates, templatesAfterSave } from './message-templates-store';

const tpl = (id: string): MessageTemplate => ({ id, name: `قالب ${id}`, channel: 'BOTH', body: `نص ${id}`, situation: 'confirmation', lang: 'ar', active: true });
const T0 = Date.parse('2026-12-17T10:00:00.000Z');

describe('reading what is stored', () => {
  it('a bare list (saved before versions) reads as itself with no version; nothing stored reads as the defaults', () => {
    expect(readStoredTemplates([tpl('a')])).toMatchObject({ templates: [tpl('a')], version: null });
    expect(readStoredTemplates(undefined)).toMatchObject({ templates: DEFAULT_TEMPLATES, version: null });
    expect(readStoredTemplates([])).toMatchObject({ templates: DEFAULT_TEMPLATES, version: null });
  });

  it('a document reads its current list and its savedAt as the version', () => {
    const doc = templatesAfterSave([tpl('a')], { templates: [tpl('b')], version: null, byUserId: 'u1' }, T0);
    expect(readStoredTemplates(doc)).toMatchObject({ templates: [tpl('b')], version: new Date(T0).toISOString() });
  });
});

describe('a save', () => {
  it('built on another version throws StaleTemplates carrying the stored one', () => {
    const doc = templatesAfterSave(undefined, { templates: [tpl('a')], version: null, byUserId: 'u1' }, T0);
    try {
      templatesAfterSave(doc, { templates: [tpl('x')], version: null, byUserId: 'u2' }, T0 + 5);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(StaleTemplates);
      expect((e as StaleTemplates).version).toBe(doc.savedAt);
    }
  });

  it('gets a version strictly later than the one it replaces, even in the same millisecond', () => {
    const one = templatesAfterSave(undefined, { templates: [tpl('a')], version: null, byUserId: 'u1' }, T0);
    const two = templatesAfterSave(one, { templates: [tpl('b')], version: one.savedAt, byUserId: 'u1' }, T0);
    expect(two.savedAt > one.savedAt).toBe(true);
    // The reader reads `current`, whatever the moment.
    expect(readStoredTemplates(two).templates).toEqual([tpl('b')]);
  });

  it(`keeps at most ${KEEP_TEMPLATE_VERSIONS} replaced lists, newest first`, () => {
    let doc = templatesAfterSave([tpl('0')], { templates: [tpl('1')], version: null, byUserId: 'u1' }, T0);
    for (let i = 2; i <= 6; i += 1) doc = templatesAfterSave(doc, { templates: [tpl(String(i))], version: doc.savedAt, byUserId: 'u1' }, T0 + i * 1000);
    expect(doc.previous).toHaveLength(KEEP_TEMPLATE_VERSIONS);
    expect(doc.previous.map((p) => p.rule[0].id)).toEqual(['5', '4', '3']);
  });
});
