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
  it('a key only she has stays until a clean reload', () => {
    const typed: Record<string, unknown> = { ...was, extra: 'e' };
    expect(keepTyped(typed, typed, { ...was })).toMatchObject({ extra: 'e' });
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
