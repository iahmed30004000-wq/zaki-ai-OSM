"use client";

import React, { createContext, useContext, useMemo, useRef } from "react";
import type { Rule } from "@/lib/confirmation-center/rules-engine/model";

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE DROP BRIDGE (RL-B1) — one thin seam between the dock's library and the canvas.
 *
 * WHAT WE CHOSE: the library keeps its own dnd-kit `DndContext` (its sensors — mouse after a few pixels, touch after a short hold — its overlay and its announcements stay exactly as the simple editor has them).
 * A rule card's grip is one more draggable of THAT context; while it is dragged, the library tells this bridge where the pointer is (client pixels) or which seat the keyboard chose, and the canvas — which
 * registered itself here — answers: it draws the lane and the line (red with the engine's sentence when it would refuse), and on release it makes the drop through the editor's own doors (`preview` / `applyMany`).
 * So the drag preview is the library's overlay, the drop targets are the canvas's lanes, and neither side knows the other's internals. Outside a provider the bridge is absent and the library draws no grip.
 * ═══════════════════════════════════════════════════════════════════════
 */

/** What is carried: a saved rule (it is assigned, its own hours stay) or a template's rule (it is made, at the dropped time). */
export type DropPayload =
  | { kind: "RULE"; ruleId: string }
  | { kind: "TEMPLATE"; rule: Rule };

/** Where it is held: at a pointer (client pixels), or on a seat the keyboard chose. */
export type DropAt =
  | { kind: "POINT"; x: number; y: number }
  | { kind: "LANE"; lane: number };

export type DropOutcome =
  | { ok: true; said: string }
  | { ok: false; sentence: string };

/** The canvas's side. `hover` draws (and returns the engine's sentence if the drop would be refused, else null); `drop` makes it; `clear` takes the drawing away. */
export interface CanvasDropTarget {
  hover: (payload: DropPayload, at: DropAt) => string | null;
  drop: (payload: DropPayload, at: DropAt) => DropOutcome;
  clear: () => void;
  /** The seats, for the keyboard's choice: how many, and the name of one. */
  lanes: () => number;
  laneLabel: (lane: number) => string;
}

export interface DropBridge {
  register: (target: CanvasDropTarget | null) => void;
  target: () => CanvasDropTarget | null;
}

const Context = createContext<DropBridge | null>(null);

export const useDropBridge = (): DropBridge | null => useContext(Context);

export function DropBridgeProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const slot = useRef<CanvasDropTarget | null>(null);
  const bridge = useMemo<DropBridge>(
    () => ({
      register: (t) => void (slot.current = t),
      target: () => slot.current,
    }),
    [],
  );
  return <Context.Provider value={bridge}>{children}</Context.Provider>;
}

/** Where a dnd-kit event's pointer is, in client pixels: where the drag started plus how far it has gone. Null for an event that carries no pointer (the keyboard). */
export function pointerOf(
  activator: Event | null,
  delta: { x: number; y: number },
): { x: number; y: number } | null {
  if (!activator) return null;
  const a = activator as Partial<MouseEvent & TouchEvent>;
  const t = a.touches?.[0] ?? a.changedTouches?.[0];
  const x = t?.clientX ?? a.clientX;
  const y = t?.clientY ?? a.clientY;
  return typeof x === "number" && typeof y === "number"
    ? { x: x + delta.x, y: y + delta.y }
    : null;
}
