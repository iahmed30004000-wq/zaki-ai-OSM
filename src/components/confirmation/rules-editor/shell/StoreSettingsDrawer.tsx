'use client';

import React, { useId, useState } from 'react';
import { RiArrowDownSLine, RiSettings3Line } from '@remixicon/react';
import { Button } from '@/components/ui/Button';

/** The name of the drawer that keeps the old page's cards in the pro mode. */
export const STORE_SETTINGS_AR = 'إعدادات المتجر العامة';

/**
 * «إعدادات المتجر العامة» (RE4f) — in the pro mode the old page's cards (the numbers, the plan builder with its drag orderings, forced hours, win-back, issues, the switches, the store versions and the centre's own save bar)
 * stay one press away, so nothing of the parity list P01–P30 is lost. Never opened it holds NOTHING (the cards are not mounted, so they ask no door); opened once it mounts them exactly as the simple body does, and closing it only hides them — what she typed in them is still there when she opens it again (F-15b · A-040).
 */
export function StoreSettingsDrawer({ children, open: controlled, onOpenChange }: { children?: React.ReactNode; open?: boolean; onOpenChange?: (open: boolean) => void }) {
  // Controlled by the shell, which draws the cards ONCE in its own tree and only shows or hides them; on its own (a test, a caller with `children`) it holds its own state and its own cards.
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const [opened, setOpened] = useState(false);
  const id = useId();
  return (
    <section className="zre-drawer" data-store-settings data-open={open ? '' : undefined} aria-label={STORE_SETTINGS_AR}>
      <Button type="button" variant="quiet" className="zre-drawer-head" aria-expanded={open} aria-controls={controlled === undefined ? id : undefined} onClick={() => {
          setOpened(true);
          setOwn(!open);
          onOpenChange?.(!open);
        }}>
        <RiSettings3Line aria-hidden className="h-4 w-4" />
        <span>{STORE_SETTINGS_AR}</span>
        <RiArrowDownSLine aria-hidden className="zre-drawer-chevron h-4 w-4" />
      </Button>
      {opened && children !== undefined && (
        <div id={id} className="zre-drawer-body" hidden={!open}>
          {children}
        </div>
      )}
    </section>
  );
}
