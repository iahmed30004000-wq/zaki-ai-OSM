import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DIGEST_PART_LIMIT, dayLabel, formatDigest, rateOf, type DigestStore } from './format';

const SARA = { name: 'سارة', pulled: 20, confirmed: 12, refused: 3 };
const LINA = { name: 'لينا', pulled: 10, confirmed: 5, refused: 5 };

describe('the daily score message', () => {
  it('counts the rate as confirmed ÷ (confirmed + refused), «—» with no decision', () => {
    expect(rateOf(12, 3)).toBe(80);
    expect(rateOf(0, 0)).toBeNull();
    expect(rateOf(0, 4)).toBe(0);
  });

  it('writes each girl on one line: pulled · confirmed · refused · rate', () => {
    const [text] = formatDigest('الاثنين 2026-12-14', [{ storeName: 'متجر أ', girls: [SARA] }]);
    expect(text).toContain('سكور التأكيد — الاثنين 2026-12-14');
    expect(text).toContain('• سارة: سحبت 20 · أكّدت 12 · ملغي 3 · نسبة 80%');
  });

  it('keeps one section per store and never puts a girl of one store under another', () => {
    const stores: DigestStore[] = [
      { storeName: 'متجر أ', girls: [SARA] },
      { storeName: 'متجر ب', girls: [LINA] },
    ];
    const [text] = formatDigest('يوم', stores);
    const a = text.indexOf('متجر: متجر أ');
    const b = text.indexOf('متجر: متجر ب');
    expect(a).toBeGreaterThan(-1);
    expect(b).toBeGreaterThan(a);
    const sectionA = text.slice(a, b);
    const sectionB = text.slice(b);
    expect(sectionA).toContain('سارة');
    expect(sectionA).not.toContain('لينا');
    expect(sectionB).toContain('لينا');
    expect(sectionB).not.toContain('سارة');
  });

  it('lists girls by name (never a ranking) and adds a total only for two girls or more', () => {
    const [text] = formatDigest('يوم', [{ storeName: 'متجر', girls: [SARA, LINA] }]);
    expect(text.indexOf('سارة')).toBeLessThan(text.indexOf('لينا')); // alphabetical
    const [three] = formatDigest('يوم', [{ storeName: 'متجر', girls: [SARA, { name: 'أمل', pulled: 1, confirmed: 0, refused: 1 }] }]);
    expect(three.indexOf('أمل')).toBeLessThan(three.indexOf('سارة')); // the weakest numbers first: by name, not by score
    expect(text).toContain('المجموع: سحب 30 · أكّد 17 · ملغي 8 · نسبة 68%');
    const [one] = formatDigest('يوم', [{ storeName: 'متجر', girls: [SARA] }]);
    expect(one).not.toContain('المجموع');
  });

  it('says a quiet store was quiet, and says so when there is no store at all', () => {
    expect(formatDigest('يوم', [{ storeName: 'متجر هادئ', girls: [] }])[0]).toContain('ما في نشاط اليوم');
    expect(formatDigest('يوم', [])[0]).toContain('ما في متاجر');
  });

  it('splits a long message at store boundaries, every part under Telegram’s limit', () => {
    const girls = Array.from({ length: 40 }, (_, i) => ({ name: `موظفة رقم ${i}`, pulled: 100 + i, confirmed: 50, refused: 10 }));
    const stores: DigestStore[] = Array.from({ length: 8 }, (_, i) => ({ storeName: `متجر ${i}`, girls }));
    const parts = formatDigest('يوم', stores);
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(DIGEST_PART_LIMIT + 200);
    for (const p of parts) expect(p.length).toBeLessThan(4096);
    // every store appears exactly once as a title across the parts
    const all = parts.join('\n');
    for (let i = 0; i < 8; i++) expect(all.split(`متجر: متجر ${i}\n`).length - 1).toBe(1);
  });

  it('puts a typed name on one line, so it cannot forge a line of the message', () => {
    const [text] = formatDigest('يوم', [{ storeName: 'متجر\nفيه   سطر', girls: [{ name: 'سارة\n• لينا: سحبت 99', pulled: 1, confirmed: 1, refused: 0 }] }]);
    expect(text).toContain('متجر: متجر فيه سطر');
    expect(text.split('\n').filter((l) => l.startsWith('• ')).length).toBe(1);
  });

  it('names the weekday in Arabic from the local calendar parts', () => {
    expect(dayLabel({ year: 2026, month: 12, day: 14, weekday: 1 })).toBe('الاثنين 2026-12-14');
  });

  it('holds no customer field: the folder reads no name, phone or address of a customer', () => {
    const folder = join(process.cwd(), 'src/lib/score-digest');
    for (const f of readdirSync(folder).filter((n) => n.endsWith('.ts') && !n.includes('.test.'))) {
      const src = readFileSync(join(folder, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(src, f).not.toMatch(/customerName|customerPhone|\bphone\b|\baddress\b|db\.customer|db\.order\b|recipientName/i);
    }
  });
});
