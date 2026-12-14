import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * RV2573 — the secret's modal tells the app owner which header carries the signature. An icon rename once ate the «X» of the header's name there («RiCloseLine-Zaki-Signature»); the contract's header is `X-Zaki-Signature`
 * (`src/lib/apps/events.ts`, the System 7 contract). The sentence is read from the screen's own source, so a wrong name cannot come back.
 */
const screen = readFileSync(join(process.cwd(), 'src/components/screens/AppStoreScreen.tsx'), 'utf8');
const events = readFileSync(join(process.cwd(), 'src/lib/apps/events.ts'), 'utf8');

describe('the signing-secret modal', () => {
  it('names the header the deliveries really carry', () => {
    expect(events).toContain("'X-Zaki-Signature'");
    expect(screen).toContain('<code dir="ltr">X-Zaki-Signature</code>');
    expect(screen).not.toMatch(/RiCloseLine-/);
  });
});
