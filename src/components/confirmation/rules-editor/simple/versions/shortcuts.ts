'use client';

import { useEffect, useRef } from 'react';
import type { EngineEditor } from '../state';

/** Typing in a field keeps the browser's own undo: the editor's shortcut answers only when the keys were pressed outside any text field. */
const inTextField = (t: EventTarget | null): boolean => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/** Ctrl/⌘+Z is undo, Ctrl/⌘+Shift+Z (and Ctrl+Y) is redo — for the draft of the editor. A shortcut, never a drawn arrow. */
export function useUndoShortcuts(editor: Pick<EngineEditor, 'canEdit' | 'undo' | 'redo'>): void {
  const latest = useRef(editor);
  useEffect(() => {
    latest.current = editor;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || inTextField(e.target)) return;
      const k = e.key.toLowerCase();
      const wantsRedo = (k === 'z' && e.shiftKey) || (k === 'y' && !e.shiftKey);
      const wantsUndo = k === 'z' && !e.shiftKey;
      if (!wantsUndo && !wantsRedo) return;
      const current = latest.current;
      if (!current.canEdit) return;
      e.preventDefault();
      if (wantsRedo) current.redo();
      else current.undo();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}
