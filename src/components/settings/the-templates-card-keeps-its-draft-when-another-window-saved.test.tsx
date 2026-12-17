// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * F-46 (A-119) — «النصوص والقوالب» ON SCREEN: THE SECOND WINDOW IS REFUSED AND KEEPS ITS DRAFT.
 *
 * Two windows hold the card. The server below is one list with a version, as the door keeps it: a save that names
 * another version gets 409 `STALE_VERSION` and changes nothing. The card sends the version it read, says the refusal
 * in the server's sentence, and «جيب آخر نسخة وخلّي مسودتي» takes the new version WITHOUT touching what was typed —
 * then says which templates the other save touched. The next save is accepted.
 */

const { api, toastFailed } = vi.hoisted(() => ({ api: vi.fn(), toastFailed: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a) }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ failed: toastFailed, success: vi.fn(), done: vi.fn() }) }));
vi.mock('@/hooks/useCan', () => ({ useCan: () => true }));

import { MessageTemplatesCard } from './MessageTemplatesCard';

type T = { id: string; name: string; channel: 'BOTH'; body: string; situation: 'confirmation'; lang: 'ar'; active: boolean };
const tpl = (id: string, name: string, body: string): T => ({ id, name, channel: 'BOTH', body, situation: 'confirmation', lang: 'ar', active: true });
const STALE_AR = 'حدا تاني حفظ القوالب من وقت ما فتحتها، فما انحفظ شي من تعديلك.';

/** The stored list and its version — the server both windows talk to. */
let server: { templates: T[]; version: string | null; n: number };
let puts: { templates: T[]; version?: string | null }[];
let gets: string[];
/** A plain GET waits here while it is held, so the screen can be looked at mid-reload. */
let held: (() => void)[] | null;
const SAMPLE = { orderNumber: 'JO-0042', customerName: null, amount: 10, currency: 'JOD', courier: null, barcode: null, region: null, storeName: null };

beforeEach(() => {
  vi.clearAllMocks();
  server = { templates: [tpl('t1', 'ترحيب', 'أهلاً بك يا زبون')], version: 'v1', n: 1 };
  puts = [];
  gets = [];
  held = null;
  api.mockImplementation(async (url: string, init?: RequestInit) => {
    if ((init?.method ?? 'GET') === 'GET') {
      gets.push(url);
      const withSample = url.endsWith('?sample=1');
      if (!withSample && held) await new Promise<void>((go) => held!.push(go));
      return {
        templates: server.templates, version: server.version, vars: [], languages: [{ code: 'ar', label: 'العربية' }],
        ...(withSample ? { sample: SAMPLE } : {}),
      };
    }
    const body = JSON.parse(String(init?.body));
    puts.push(body);
    if ((body.version ?? null) !== server.version) {
      throw Object.assign(new Error(STALE_AR), { status: 409, data: { code: 'STALE_VERSION', errorAr: STALE_AR, version: server.version } });
    }
    server.n += 1;
    server = { templates: body.templates, version: `v${server.n}`, n: server.n };
    return { templates: server.templates, version: server.version };
  });
});
afterEach(() => cleanup());

async function openGroup() {
  render(<MessageTemplatesCard />);
  fireEvent.click(await screen.findByRole('button', { name: /التأكيد/ }));
  return screen.getByDisplayValue('أهلاً بك يا زبون') as HTMLTextAreaElement;
}

describe('the second window', () => {
  it('sends the version it read', async () => {
    await openGroup();
    fireEvent.click(screen.getByRole('button', { name: /احفظ القوالب/ }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].version).toBe('v1');
  });

  it('is refused when another window saved in between: the sentence is shown, nothing is overwritten, the draft stays', async () => {
    const box = await openGroup();
    // The other window saves first: it adds a template.
    server = { templates: [...server.templates, tpl('t2', 'تذكير التوصيل', 'طلبك بالطريق')], version: 'v2', n: 2 };

    fireEvent.change(box, { target: { value: 'أهلاً وسهلاً بك يا زبون' } });
    fireEvent.click(screen.getByRole('button', { name: /احفظ القوالب/ }));

    expect(await screen.findByText(new RegExp(STALE_AR.slice(0, 20)))).toBeTruthy();
    // Nothing of the other window's work was replaced.
    expect(server.templates.map((t) => t.id)).toEqual(['t1', 't2']);
    expect(server.version).toBe('v2');
    // The draft is still on screen.
    expect((screen.getByDisplayValue('أهلاً وسهلاً بك يا زبون') as HTMLTextAreaElement).value).toBe('أهلاً وسهلاً بك يا زبون');
    expect(toastFailed).not.toHaveBeenCalled();
  });

  it('«جيب آخر نسخة وخلّي مسودتي» keeps what was typed, names what the other save changed, and the next save is accepted', async () => {
    const box = await openGroup();
    server = { templates: [...server.templates, tpl('t2', 'تذكير التوصيل', 'طلبك بالطريق')], version: 'v2', n: 2 };
    fireEvent.change(box, { target: { value: 'أهلاً وسهلاً بك يا زبون' } });
    fireEvent.click(screen.getByRole('button', { name: /احفظ القوالب/ }));

    fireEvent.click(await screen.findByRole('button', { name: 'جيب آخر نسخة وخلّي مسودتي' }));
    expect(await screen.findByText(/اللي تغيّر عند غيرك: تذكير التوصيل/)).toBeTruthy();
    expect(screen.getByDisplayValue('أهلاً وسهلاً بك يا زبون')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /احفظ القوالب/ }));
    await waitFor(() => expect(server.version).toBe('v3'));
    expect(puts.at(-1)?.version).toBe('v2');
    expect(server.templates[0].body).toBe('أهلاً وسهلاً بك يا زبون');
  });

  it('the same window saves twice in a row: the second save names the version the first returned', async () => {
    const box = await openGroup();
    fireEvent.change(box, { target: { value: 'أول تعديل للنص' } });
    fireEvent.click(screen.getByRole('button', { name: /احفظ القوالب/ }));
    await waitFor(() => expect(server.version).toBe('v2'));
    fireEvent.change(screen.getByDisplayValue('أول تعديل للنص'), { target: { value: 'تاني تعديل للنص' } });
    fireEvent.click(screen.getByRole('button', { name: /احفظ القوالب/ }));
    await waitFor(() => expect(server.version).toBe('v3'));
    expect(puts.map((p) => p.version)).toEqual(['v1', 'v2']);
    expect(screen.queryByText(new RegExp(STALE_AR.slice(0, 20)))).toBeNull();
  });

  it('«جيب آخر نسخة» reads without the sample order and keeps the preview it had; «احفظ القوالب» waits for it', async () => {
    const box = await openGroup();
    server = { templates: [...server.templates, tpl('t2', 'تذكير التوصيل', 'طلبك بالطريق')], version: 'v2', n: 2 };
    fireEvent.change(box, { target: { value: 'أهلاً وسهلاً بك يا زبون' } });
    fireEvent.click(screen.getByRole('button', { name: /احفظ القوالب/ }));

    held = [];
    fireEvent.click(await screen.findByRole('button', { name: 'جيب آخر نسخة وخلّي مسودتي' }));
    await waitFor(() => expect(gets.at(-1)).toBe('/api/settings/messages'));
    // While the reload is out, the save cannot go with the old version.
    expect((screen.getByRole('button', { name: /احفظ القوالب/ }) as HTMLButtonElement).disabled).toBe(true);
    held.splice(0).forEach((go) => go());
    held = null;
    expect(await screen.findByText(/اللي تغيّر عند غيرك/)).toBeTruthy();
    expect((screen.getByRole('button', { name: /احفظ القوالب/ }) as HTMLButtonElement).disabled).toBe(false);
    expect(gets.filter((u) => u.endsWith('?sample=1'))).toHaveLength(1);
    // The preview is still drawn with the order it had.
    expect(screen.getByText('JO-0042')).toBeTruthy();
  });
});
