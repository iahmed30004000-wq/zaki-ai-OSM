import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { proEditorWired } from './flags';

/** RE4c — the shell's `pro` slot is typed, empty by default, and the pro editor stays unreachable: the flag is off and nothing mounts `ProEditor` yet (RE4f does, with the flag). */
const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');
const EDITOR = 'src/components/confirmation/rules-editor';

describe('the pro slot', () => {
  it('the shell takes `pro` as a typed node that defaults to null and draws it only when wired', () => {
    const shell = read(`${EDITOR}/shell/RulesEditorShell.tsx`);
    expect(shell).toMatch(/pro = null/);
    expect(shell).toMatch(/pro\?: React\.ReactNode/);
    expect(shell).toMatch(/proWired && mode === 'pro' && pro !== null/);
  });

  it('the mount passes `pro` through and defaults it to null', () => {
    const mount = read(`${EDITOR}/simple/versions/EngineEditorMount.tsx`);
    expect(mount).toMatch(/pro = null/);
    expect(mount).toMatch(/pro=\{pro\}/);
  });

  it('NEGATIVE: the flag is still off, and nothing outside `pro/` imports the pro editor', () => {
    expect(proEditorWired).toBe(false);
    for (const f of ['shell/RulesEditorShell.tsx', 'shell/RulesEditorLoader.tsx', 'simple/versions/EngineEditorMount.tsx']) expect(read(`${EDITOR}/${f}`), f).not.toMatch(/pro\/ProEditor|ProEditor'/);
  });
});
