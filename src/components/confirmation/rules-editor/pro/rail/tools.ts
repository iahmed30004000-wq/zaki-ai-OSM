/**
 * THE RAIL'S TOOLS (RE4c) — a typed registry. The rail DRAWS only the tools with `wired: true` (A0c: a tool that does nothing is not drawn). RE4c2 flips `move`, `cut` and `stamp` to wired
 * as it gives them a pointer handler (`canvas/pointer.ts`); until then they exist here and nowhere on the screen.
 */
export const RAIL_TOOL_IDS = ['select', 'move', 'cut', 'stamp', 'hand', 'zoom'] as const;
export type RailToolId = (typeof RAIL_TOOL_IDS)[number];

export interface RailTool {
  id: RailToolId;
  labelAr: string;
  /** The one-letter shortcut, as typed on the Latin layout; shown in the tooltip. */
  key: string;
  wired: boolean;
  /** One sentence of what the tool does, for the tooltip and the screen reader. */
  hintAr: string;
}

export const RAIL_TOOLS: readonly RailTool[] = [
  { id: 'select', labelAr: 'اختيار', key: 'V', wired: true, hintAr: 'اكبس على قاعدة لتختارها، أو اسحب على فراغ لاختيار عدّة قواعد' },
  { id: 'move', labelAr: 'سحب/تحريك', key: 'M', wired: false, hintAr: 'حرّك القاعدة أو غيّر طولها' },
  { id: 'cut', labelAr: 'قصّ الوقت', key: 'C', wired: false, hintAr: 'اقصّ القاعدة عند هالوقت' },
  { id: 'stamp', labelAr: 'نسخ ختم', key: 'S', wired: false, hintAr: 'انسخ القاعدة لمكان تاني' },
  { id: 'hand', labelAr: 'يد', key: 'H', wired: true, hintAr: 'اسحب اللوحة لتتحرك بيها' },
  { id: 'zoom', labelAr: 'تكبير', key: 'Z', wired: true, hintAr: 'اكبس لتكبّر، وAlt مع الكبسة لتصغّر' },
];

export const wiredTools = (tools: readonly RailTool[] = RAIL_TOOLS): RailTool[] => tools.filter((t) => t.wired);
export const toolOfKey = (key: string, tools: readonly RailTool[] = RAIL_TOOLS): RailTool | null => wiredTools(tools).find((t) => t.key === key.toUpperCase()) ?? null;
export const tooltipOf = (t: RailTool): string => `${t.labelAr} (${t.key})`;
