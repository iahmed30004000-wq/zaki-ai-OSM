import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendTemplateMessage } from './cloud-api';

/**
 * `sendTemplateMessage` GAINED ONE OPTION — a document in the template's header («المرتجعات المتأخرة») — and its old calls
 * («بعد لا يرد», the call sheet) send exactly the body they always sent.
 */

const bodies: unknown[] = [];
const fakeFetch = vi.fn(async (_url: string, init: RequestInit) => {
  bodies.push(JSON.parse(String(init.body)));
  return new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }), { status: 200 });
});

afterEach(() => {
  bodies.length = 0;
  vi.unstubAllGlobals();
});

const base = { phoneNumberId: 'pn', token: 'tok', to: '962790000001', templateName: 'tpl', templateLang: 'ar' };

describe('the template call', () => {
  it('without a header: the body values only — as it always was', async () => {
    vi.stubGlobal('fetch', fakeFetch);
    await sendTemplateMessage({ ...base, bodyValues: ['سارة', 'JO-1'] });
    expect(bodies[0]).toMatchObject({
      type: 'template',
      template: { name: 'tpl', language: { code: 'ar' }, components: [{ type: 'body', parameters: [{ type: 'text', text: 'سارة' }, { type: 'text', text: 'JO-1' }] }] },
    });
    await sendTemplateMessage({ ...base, bodyValues: [] });
    expect((bodies[1] as { template: Record<string, unknown> }).template.components).toBeUndefined();
  });

  it('with a document header: the header first, then the body', async () => {
    vi.stubGlobal('fetch', fakeFetch);
    const r = await sendTemplateMessage({ ...base, bodyValues: ['هيثم', '3', '10'], headerDocument: { mediaId: 'm1', fileName: 'late.xlsx' } });
    expect(r).toEqual({ ok: true, wamid: 'wamid.1' });
    expect((bodies[0] as { template: { components: unknown[] } }).template.components).toEqual([
      { type: 'header', parameters: [{ type: 'document', document: { id: 'm1', filename: 'late.xlsx' } }] },
      { type: 'body', parameters: [{ type: 'text', text: 'هيثم' }, { type: 'text', text: '3' }, { type: 'text', text: '10' }] },
    ]);
  });
});
