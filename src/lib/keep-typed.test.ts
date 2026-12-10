import { describe, expect, it } from 'vitest';
import { keepTyped, keepTypedText } from './keep-typed';

describe('keepTyped — a background read refreshes what is shown, never what is being edited', () => {
  const was = { a: 'one', b: 'two', c: { x: 1 } };
  it('a key she did not touch takes the server\'s new value', () => {
    expect(keepTyped({ ...was }, was, { a: 'ONE', b: 'two', c: { x: 1 } })).toEqual({ a: 'ONE', b: 'two', c: { x: 1 } });
  });
  it('NEGATIVE: a key she typed in keeps her text, whatever the server says now', () => {
    expect(keepTyped({ ...was, a: 'typed' }, was, { a: 'ONE', b: 'TWO', c: { x: 1 } })).toEqual({ a: 'typed', b: 'TWO', c: { x: 1 } });
  });
  it('a nested edit counts as an edit of its key', () => {
    expect(keepTyped({ ...was, c: { x: 2 } }, was, { a: 'one', b: 'two', c: { x: 9 } }).c).toEqual({ x: 2 });
  });
  it('a key she typed that the server no longer holds stays', () => {
    expect(keepTyped({ a: 'typed', b: 'two' }, { a: 'one', b: 'two' }, { b: 'two' } as Record<string, string>)).toEqual({ a: 'typed', b: 'two' });
  });
  it('a key the server dropped (a colleague reset it) and she did not touch goes too — a save must not bring it back', () => {
    expect(keepTyped({ a: 'one', b: 'two' }, { a: 'one', b: 'two' }, { b: 'two' } as Record<string, string>)).toEqual({ b: 'two' });
  });
  it('no earlier server word: untouched means equal to nothing', () => {
    expect(keepTyped({ a: 'typed' }, null, { a: 'server' })).toEqual({ a: 'typed' });
  });
  it('text boxes follow the same rule', () => {
    expect(keepTypedText('http://x', 'http://x', 'http://y')).toBe('http://y');
    expect(keepTypedText('typed', 'http://x', 'http://y')).toBe('typed');
    expect(keepTypedText('', null, 'http://y')).toBe('http://y');
  });
});
