import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { stripComments } from './guard-source';

/**
 * A POST THAT ONLY ASKS DOES NOT MOVE THE COUNTERS (A-136, audit F-49).
 *
 * `apiFetch` raises «her work changed» after every write the server accepted, and the bell, the work chips and the carts badge
 * read again. A search, a preview or a check is sent as a POST too, but it writes nothing — the palette's search on every
 * keystroke would otherwise be three reads a burst. Each of those says `quiet`. (The rules editor's dry run and suggestions
 * go through a plain `fetch`, which never raises the event.)
 */
const ASKS_ONLY: Array<[file: string, door: string]> = [
  ['src/components/shell/CommandPalette.tsx', "('/api/palette', {\n          method: 'POST',"],
  ['src/components/confirmation/CustomerOnTheLine.tsx', "('/api/confirmation/callback-take/search', {"],
  ['src/components/settings/WaybillPrintCard.tsx', '/waybill/preview`, {'],
  ['src/components/settings/waybill-editor/WaybillEditor.tsx', '/waybill/preview`, {'],
  ['src/components/inventory/PlacementSheet.tsx', "('/api/inventory/placement/preview', {"],
  ['src/components/confirmation/OwnRulesCard.tsx', '(PREVIEW_DOOR, {'],
  ['src/components/confirmation/OwnRulesCard.tsx', '(`${DOOR}/${encodeURIComponent(rule.id)}`, {'],
  ['src/components/confirmation/WinbackBulkCard.tsx', "post({ action: 'rehand-preview'"],
];

describe('every POST that only asks is quiet', () => {
  it.each(ASKS_ONLY)('%s › %s', (file, door) => {
    const src = stripComments(readFileSync(join(process.cwd(), file), 'utf8'));
    const at = src.indexOf(door);
    expect(at, `${file}: ما لقيت الباب`).toBeGreaterThan(-1);
    // The call's own options, up to the end of its object.
    const call = src.slice(at, at + 400);
    expect(call, `${file}: سؤال بلا \`quiet\` — بيحرّك عدّادات الهيدر`).toMatch(/\bquiet\b/);
  });

  it('and the dry run and the suggestions read through a plain fetch, which raises nothing', () => {
    for (const f of ['src/components/confirmation/rules-editor/simple/dryrun/client.ts', 'src/components/confirmation/rules-editor/simple/start/client.ts']) {
      const src = stripComments(readFileSync(join(process.cwd(), f), 'utf8'));
      expect(src, f).not.toMatch(/\bapi(?:Fetch|Json)\b/);
    }
  });
});
