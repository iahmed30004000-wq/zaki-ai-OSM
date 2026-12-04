import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { proEditorWired } from './flags';

/** RE4c → RE4f — the shell's `pro` slot is typed and `null` by default; RE4f fills it from the page's mount (lazily) and flips the flag in the same change. */
const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');
const EDITOR = 'src/components/confirmation/rules-editor';

describe('the pro slot', () => {
  it('the shell takes `pro` as a typed node that defaults to null and draws it only when wired and chosen', () => {
    const shell = read(`${EDITOR}/shell/RulesEditorShell.tsx`);
    expect(shell).toMatch(/pro = null/);
    expect(shell).toMatch(/pro\?: React\.ReactNode/);
    expect(shell).toMatch(/proWired && mode === 'pro' && pro !== null/);
  });

  it('the mount takes `pro` (null by default) and fills it with the pro mount, loaded lazily', () => {
    const mount = read(`${EDITOR}/simple/versions/EngineEditorMount.tsx`);
    expect(mount).toMatch(/pro = null/);
    expect(mount).toMatch(/pro=\{pro \?\? <ProEditorMount editor=\{editor\} \/>\}/);
    expect(mount).toMatch(/dynamic\(\(\) => import\('\.\.\/\.\.\/pro\/mount'\)/);
  });

  it('the flag is the ONE line that says the pro editor is wired — and it is on', () => {
    expect(proEditorWired).toBe(true);
    expect(read(`${EDITOR}/shell/flags.ts`)).toMatch(/proEditorWired: boolean = true;/);
  });

  it('NEGATIVE: nothing in the shell imports the pro editor — only the page’s mount, through the lazy `pro/mount` door', () => {
    for (const f of ['shell/RulesEditorShell.tsx', 'shell/RulesEditorLoader.tsx', 'shell/StoreSettingsDrawer.tsx']) expect(read(`${EDITOR}/${f}`), f).not.toMatch(/pro\/ProEditor|pro\/mount|ProEditor'/);
  });
});
