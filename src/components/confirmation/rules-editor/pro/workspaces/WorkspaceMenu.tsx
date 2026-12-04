'use client';

import React, { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { RiCheckLine, RiDeleteBinLine, RiEditLine, RiLayoutLine } from '@remixicon/react';
import type { Layout, ViewAction } from '../model';
import { applyWorkspace } from './builtin';
import { WORKSPACE_LIMITS } from './model/workspaces';
import { activeWorkspace, deleteWorkspace, nextWorkspaceId, renameWorkspace, saveWorkspaceAs, switchWorkspace, updateWorkspace, type WorkspaceBook } from './model';

/**
 * «مساحة عمل» (RE4e) — save, restore, rename and delete panel layouts. Controlled: `book` is the model's document, every change leaves as the next book (`onBookChange`, which the parent
 * keeps and writes through the model's storage), and switching also hands the dock the actions that apply the layout (`onApply`). `current` is the live layout «حفظ كـ» and «تحديث» keep.
 * The layouts are the browser's own preference — they work the same for a person who can only view the rules. The last workspace has no «حذف» (it cannot be deleted); a full book has no
 * «حفظ كـ».
 */
export interface WorkspaceMenuProps {
  book: WorkspaceBook;
  current: Layout;
  onBookChange: (book: WorkspaceBook) => void;
  onApply: (actions: ViewAction[]) => void;
  /** False when the browser refused to remember the last change — the menu says so. */
  persisted?: boolean;
}

export function WorkspaceMenu({ book, current, onBookChange, onApply, persisted = true }: WorkspaceMenuProps) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; text: string } | null>(null);
  const active = activeWorkspace(book);
  const full = book.workspaces.length >= WORKSPACE_LIMITS.max;
  const canSaveAs = name.trim() !== '' && !full;

  const pick = (id: string) => {
    const w = book.workspaces.find((x) => x.id === id);
    if (!w) return;
    onBookChange(switchWorkspace(book, id));
    onApply(applyWorkspace(w));
  };
  const saveAs = () => {
    if (!canSaveAs) return;
    onBookChange(saveWorkspaceAs(book, nextWorkspaceId(book), name, current));
    setName('');
  };
  const rename = () => {
    if (renaming) onBookChange(renameWorkspace(book, renaming.id, renaming.text));
    setRenaming(null);
  };

  return (
    <div className="zre-pm-ws" data-view="workspace-menu">
      <Button type="button" size="sm" variant="secondary" aria-expanded={open} aria-controls="zre-pm-ws-panel" onClick={() => setOpen(!open)}>
        <RiLayoutLine aria-hidden className="zre-pm-icon" />
        مساحة عمل: {active.nameAr}
      </Button>
      {open && (
        <div id="zre-pm-ws-panel" className="zre-pm-ws-panel" role="group" aria-label="مساحات العمل">
          {!persisted && <p className="zre-pm-warn" role="status" data-not-persisted>المتصفح ما قبل يحفظ التغيير — بيضل لهالجلسة بس.</p>}
          <ul className="zre-pm-ws-list">
            {book.workspaces.map((w) => (
              <li key={w.id} data-workspace={w.id}>
                {renaming?.id === w.id ? (
                  <input
                    className="zre-pm-input"
                    aria-label="اسم مساحة العمل"
                    maxLength={WORKSPACE_LIMITS.nameMax}
                    value={renaming.text}
                    autoFocus
                    onChange={(e) => setRenaming({ id: w.id, text: e.target.value })}
                    onBlur={rename}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') rename();
                      if (e.key === 'Escape') setRenaming(null);
                    }}
                  />
                ) : (
                  <Button type="button" size="sm" variant={w.id === book.active ? 'primary' : 'quiet'} className="zre-pm-ws-item" aria-current={w.id === book.active ? 'true' : undefined} onClick={() => pick(w.id)}>
                    {w.id === book.active && <RiCheckLine aria-hidden className="zre-pm-icon" />}
                    {w.nameAr}
                  </Button>
                )}
                <IconButton label={`إعادة تسمية ${w.nameAr}`} size="sm" onClick={() => setRenaming({ id: w.id, text: w.nameAr })}>
                  <RiEditLine aria-hidden className="zre-pm-icon" />
                </IconButton>
                {book.workspaces.length > 1 && (
                  <IconButton label={`حذف ${w.nameAr}`} size="sm" onClick={() => onBookChange(deleteWorkspace(book, w.id))}>
                    <RiDeleteBinLine aria-hidden className="zre-pm-icon" />
                  </IconButton>
                )}
              </li>
            ))}
          </ul>
          <Button type="button" size="sm" variant="secondary" onClick={() => onBookChange(updateWorkspace(book, book.active, current))}>
            تحديث «{active.nameAr}» بالترتيب الحالي
          </Button>
          {full ? (
            <p className="zre-pm-empty" data-full>وصلت للحد ({WORKSPACE_LIMITS.max} مساحات) — احذف وحدة عشان تحفظ جديدة.</p>
          ) : (
            <div className="zre-pm-ws-save">
              <input className="zre-pm-input" aria-label="اسم المساحة الجديدة" placeholder="اسم المساحة الجديدة" maxLength={WORKSPACE_LIMITS.nameMax} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveAs()} />
              <Button type="button" size="sm" variant="secondary" disabled={!canSaveAs} onClick={saveAs}>حفظ كمساحة جديدة</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
