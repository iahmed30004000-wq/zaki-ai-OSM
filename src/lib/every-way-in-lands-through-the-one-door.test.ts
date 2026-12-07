import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Login, the store picker (`/entry`, `?change=1`) and «/» all end at «/», and «/» (and /no-access) ask
 * `landingRouteFor` — the one place that reads the saved menu order. A literal screen in any of them
 * would be a second answer to «where do I land», so this reads the sources and fails on one.
 */
const read = (p: string) => readFileSync(p, 'utf8');
const SCREEN = /(router\.(replace|push)|redirect)\(\s*(?:await\s+)?['"`]\/(?!login|pending|entry|\?|['"`])[^'"`]*['"`]/;

describe('every way in lands through the one door', () => {
  it('«/» and /no-access ask landingRouteFor', () => {
    expect(read('src/app/(system)/page.tsx')).toContain('landingRouteFor(');
    expect(read('src/app/(system)/no-access/page.tsx')).toContain('landingRouteFor(');
  });

  it('the store picker goes to «/» only — never to a named screen', () => {
    const src = read('src/components/shell/EntryPicker.tsx');
    expect(src).toMatch(/router\.replace\('\/'\)/);
    expect(src).not.toMatch(SCREEN);
  });

  it('login goes to «/», «/pending» or «/entry» only', () => {
    expect(read('src/app/(system)/login/page.tsx')).not.toMatch(SCREEN);
  });
});
