/**
 * THE RAIL'S TOOLS (RE4c) — a typed registry. The rail DRAWS only the tools with `wired: true` (A0c: a tool that does nothing is not drawn). RE4c2 flipped `move`, `cut` and `stamp` to wired
 * together with their pointer handlers (`canvas/pointer.ts`) and their tests; an editing tool is drawn only for a viewer who may edit.
 */
export const RAIL_TOOL_IDS = ['select', 'move', 'draw', 'cut', 'stamp', 'hand', 'zoom'] as const;
export type RailToolId = (typeof RAIL_TOOL_IDS)[number];

export interface RailTool {
  id: RailToolId;
  labelAr: string;
  /** The one-letter shortcut, as typed on the Latin layout; shown in the tooltip. */
  key: string;
  wired: boolean;
  /** An editing tool: drawn (and its key live) only for a viewer who may edit the rules. */
  edits: boolean;
  /** One sentence of what the tool does, for the tooltip and the screen reader. */
  hintAr: string;
}

export const RAIL_TOOLS: readonly RailTool[] = [
  { id: 'select', labelAr: 'اختيار', key: 'V', wired: true, edits: false, hintAr: 'اكبس على قاعدة لتختارها، أو اسحب على فراغ لاختيار عدّة قواعد' },
  { id: 'move', labelAr: 'سحب/تحريك', key: 'M', wired: true, edits: true, hintAr: 'حرّك القاعدة أو غيّر طولها' },
  { id: 'draw', labelAr: 'رسم', key: 'R', wired: true, edits: true, hintAr: 'اسحب على صف موظفة لترسم قاعدة جديدة على وقت' },
  { id: 'cut', labelAr: 'قصّ الوقت', key: 'C', wired: true, edits: true, hintAr: 'اقصّ القاعدة عند هالوقت' },
  { id: 'stamp', labelAr: 'نسخ ختم', key: 'S', wired: true, edits: true, hintAr: 'انسخ القاعدة لمكان تاني' },
  { id: 'hand', labelAr: 'يد', key: 'H', wired: true, edits: false, hintAr: 'اسحب اللوحة لتتحرك بيها' },
  { id: 'zoom', labelAr: 'تكبير', key: 'Z', wired: true, edits: false, hintAr: 'اكبس لتكبّر، وAlt مع الكبسة لتصغّر' },
];

export const wiredTools = (tools: readonly RailTool[] = RAIL_TOOLS): RailTool[] => tools.filter((t) => t.wired);
/** The tools a viewer is given: the wired ones, and the editing ones only when she may edit. */
export const drawnTools = (tools: readonly RailTool[] = RAIL_TOOLS, editing = false): RailTool[] => wiredTools(tools).filter((t) => editing || !t.edits);
export const toolOfKey = (key: string, tools: readonly RailTool[] = RAIL_TOOLS, editing = false): RailTool | null => drawnTools(tools, editing).find((t) => t.key === key.toUpperCase()) ?? null;
export const tooltipOf = (t: RailTool): string => `${t.labelAr} (${t.key})`;
