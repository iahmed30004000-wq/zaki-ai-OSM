'use client';

import React from 'react';
import { RiCursorLine, RiHand, RiZoomInLine } from '@remixicon/react';
import { IconButton } from '@/components/ui/IconButton';
import { RAIL_TOOLS, tooltipOf, wiredTools, type RailTool, type RailToolId } from './tools';

const ICONS: Partial<Record<RailToolId, React.ReactNode>> = {
  select: <RiCursorLine aria-hidden className="h-5 w-5" />,
  hand: <RiHand aria-hidden className="h-5 w-5" />,
  zoom: <RiZoomInLine aria-hidden className="h-5 w-5" />,
};

/**
 * THE TOOL RAIL (RE4c) — the narrow strip of tools at the canvas's side. It draws ONLY the tools whose `wired` flag is true (`tools.ts`): a tool that does nothing is not drawn (A0c). Each button
 * shows its one-letter shortcut in its tooltip and is the pressed one when it is the active tool. A tool without a picture is not drawn either — the registry and the pictures are kept together here.
 */
export function ToolRail({ active, onChange, tools = RAIL_TOOLS }: { active: RailToolId; onChange: (id: RailToolId) => void; tools?: readonly RailTool[] }) {
  const drawn = wiredTools(tools).filter((t) => ICONS[t.id]);
  if (drawn.length === 0) return null;
  return (
    <div className="zre-rail" role="toolbar" aria-label="أدوات اللوحة" aria-orientation="vertical" data-tool-rail>
      {drawn.map((t) => (
        <IconButton key={t.id} label={tooltipOf(t)} className="zre-rail-tool" aria-pressed={t.id === active} aria-keyshortcuts={t.key} data-tool={t.id} onClick={() => onChange(t.id)}>
          {ICONS[t.id]}
        </IconButton>
      ))}
    </div>
  );
}
