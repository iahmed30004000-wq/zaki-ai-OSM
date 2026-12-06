import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { APP_NAME, APP_NAME_ACCENT, APP_NAME_LEAD, APP_TAGLINE } from './app-brand';

const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

/**
 * THE APP'S NAME AND ITS LINE LIVE IN ONE FILE.
 *
 * «Zaki AI OMS» survived its own rename in four places because each one
 * typed the name. The screens now import it from `lib/app-brand.ts`; the two
 * static files that cannot import are held to the same words here.
 */
describe('the app name', () => {
  it('is «Zaki OMS», and the line under it is Arabic', () => {
    expect(APP_NAME).toBe('Zaki OMS');
    expect(`${APP_NAME_LEAD} ${APP_NAME_ACCENT}`).toBe(APP_NAME);
    expect(APP_TAGLINE).toBe('مدير الطلبات');
  });

  it('is what the sidebar and the entry screens draw — not a copy typed there', () => {
    for (const rel of ['src/components/shell/Sidebar.tsx', 'src/components/shell/BrandStage.tsx']) {
      const src = read(rel);
      expect(src, `${rel}: لا يقرأ الاسم من app-brand`).toContain("from '@/lib/app-brand'");
      expect(src, `${rel}: الاسم مكتوب بيده`).not.toMatch(/Zaki\s*<span/);
      expect(src, `${rel}: السطر الإنجليزي القديم`).not.toMatch(/Intelligent Systems/i);
    }
  });

  it('is what the title, the installed app, the passkey and the authenticator say', () => {
    for (const rel of [
      'src/app/(system)/layout.tsx',
      'src/app/(system)/register/page.tsx',
      'src/app/global-error.tsx',
      'src/app/api/auth/passkey/route.ts',
      'src/lib/two-factor.ts',
    ]) {
      expect(read(rel), `${rel}: لا يقرأ الاسم من app-brand`).toMatch(/app-brand'/);
    }
  });

  it('is the same in the two static files that cannot import it', () => {
    const manifest = JSON.parse(read('public/manifest.webmanifest'));
    expect(manifest.name).toBe(APP_NAME);
    expect(manifest.short_name).toBe(APP_NAME);
    expect(read('public/offline.html')).toContain(`— ${APP_NAME}</title>`);
  });

  it('and the old name is nowhere in the shipped source', () => {
    for (const rel of [
      'public/manifest.webmanifest',
      'public/offline.html',
      'src/components/shell/Sidebar.tsx',
      'src/components/shell/BrandStage.tsx',
      'src/app/(system)/layout.tsx',
    ]) {
      expect(read(rel), `${rel}: الاسم القديم`).not.toMatch(/Zaki AI OMS/);
    }
  });
});
