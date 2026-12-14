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
export function StoreSettingsDrawer({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const id = useId();
  return (
    <section className="zre-drawer" data-store-settings data-open={open ? '' : undefined} aria-label={STORE_SETTINGS_AR}>
      <Button type="button" variant="quiet" className="zre-drawer-head" aria-expanded={open} aria-controls={id} onClick={() => {
          setOpened(true);
          setOpen((v) => !v);
        }}>
        <RiSettings3Line aria-hidden className="h-4 w-4" />
        <span>{STORE_SETTINGS_AR}</span>
        <RiArrowDownSLine aria-hidden className="zre-drawer-chevron h-4 w-4" />
      </Button>
      {opened && (
        <div id={id} className="zre-drawer-body" hidden={!open}>
          {children}
        </div>
      )}
    </section>
  );
}
