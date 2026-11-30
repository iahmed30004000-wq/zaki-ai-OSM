import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('AppStoreScreen signature header text', () => {
  const src = readFileSync(join(__dirname, 'AppStoreScreen.tsx'), 'utf8');
  it('names the real header X-Zaki-Signature', () => {
    expect(src).toContain('<code dir="ltr">X-Zaki-Signature</code>');
    expect(src).not.toContain('RiCloseLine-Zaki');
  });
});
