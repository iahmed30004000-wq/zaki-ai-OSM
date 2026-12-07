import { describe, expect, it } from 'vitest';
import { EDITOR_MODE_STORAGE_KEY, defaultEditorMode, modeOf, readEditorMode, storedEditorMode, writeEditorMode } from './mode';

const memory = (initial: Record<string, string> = {}) => {
  const data = { ...initial };
  return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
};
const refusing = { getItem: (): string | null => { throw new Error('denied'); }, setItem: (): void => { throw new Error('full'); } };
const stored = (v: string) => memory({ [EDITOR_MODE_STORAGE_KEY]: v });

describe('the editor mode, per user', () => {
  it('nothing stored and nobody known → simple', () => {
    expect(readEditorMode(memory(), true)).toBe('simple');
    expect(readEditorMode(memory(), true, null)).toBe('simple');
  });
  it('pro is read only when wired; a value this build does not know is no choice', () => {
    expect(readEditorMode(stored('pro'), true)).toBe('pro');
    expect(readEditorMode(stored('pro'), false)).toBe('simple');
    expect(storedEditorMode(stored('expert'), true)).toBe('NONE');
    expect(readEditorMode(stored('expert'), true, false)).toBe('simple');
  });
  it('THE DEFAULT MATRIX (no stored choice): the owner who may edit → pro · a supervisor who only reads → simple · rights not known yet → simple · not wired → simple', () => {
    expect(readEditorMode(memory(), true, true)).toBe('pro');
    expect(readEditorMode(memory(), true, false)).toBe('simple');
    expect(readEditorMode(memory(), true, null)).toBe('simple');
    expect(readEditorMode(memory(), false, true)).toBe('simple');
    expect(defaultEditorMode(true, true)).toBe('pro');
  });
  it('PH1 — A PHONE with no stored choice opens «بسيط» even for the owner who may edit; the desk is as it was', () => {
    expect(modeOf('NONE', true, true, true)).toBe('simple');
    expect(defaultEditorMode(true, true, true)).toBe('simple');
    expect(modeOf('NONE', true, true, false)).toBe('pro');
    expect(modeOf('NONE', true, true)).toBe('pro');
  });
  it('PH1 — her stored choice still wins on a phone: pro stays pro, simple stays simple', () => {
    expect(modeOf('pro', true, true, true)).toBe('pro');
    expect(modeOf('simple', true, true, true)).toBe('simple');
  });
  it('THE STORED CHOICE ALWAYS WINS: simple stays simple for the owner; pro stays pro (view-only) for a viewer who may not edit', () => {
    expect(readEditorMode(stored('simple'), true, true)).toBe('simple');
    expect(readEditorMode(stored('pro'), true, false)).toBe('pro');
    expect(modeOf('pro', false, true)).toBe('pro');
    expect(modeOf('pro', true, false)).toBe('simple');
  });
  it('write: pro is kept when wired and never written when not', () => {
    const wired = memory();
    expect(writeEditorMode(wired, 'pro', true)).toBe(true);
    expect(wired.data[EDITOR_MODE_STORAGE_KEY]).toBe('pro');
    const off = memory();
    writeEditorMode(off, 'pro', false);
    expect(off.data[EDITOR_MODE_STORAGE_KEY]).toBe('simple');
  });
  it('NEGATIVE: a storage that refuses never throws — it reads simple EVEN for the owner (nothing is known of her choice), and write says false', () => {
    expect(readEditorMode(refusing, true)).toBe('simple');
    expect(readEditorMode(refusing, true, true)).toBe('simple');
    expect(storedEditorMode(refusing, true)).toBe('FAILED');
    expect(writeEditorMode(refusing, 'simple', true)).toBe(false);
  });
});
