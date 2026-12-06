/**
 * THE SHELL'S MOUNT POINTS (RE3a) — the named places the next pieces of the editor are built into, each a typed prop of `RulesEditorShell` that defaults to `null` and is NOT drawn
 * while it is empty (no empty panel, no placeholder). RE3c/d/e fill them; the shell's tests pin that a filled slot lands in its own named region and an empty one leaves no trace.
 *
 *  · `builderCard` — the rule builder (the one card that writes a rule), above the body.
 *  · `library`     — the library of named rules and templates, a side column beside the body.
 *  · `summary`     — the summary / schedule / «افحص» area, under the body.
 *  · `saveBar`     — the save bar's region, at the foot of the page.
 *  · `banner`      — (RE3c1) the waiting-change notice, at the very top of the editor.
 *  · `versions`    — (RE3c1) «النسخ السابقة», under the summary.
 *  · `dryRun`      — (RE5a2) «جرّب على أمس», between the summary and the versions.
 *  · `performance` — (RE5b) «الأداء», what each rule did while it was active: under the summary, above «النسخ السابقة».
 *  · `analysis`    — (RE5c) «التحليل»: the heatmap, the comparison and the experiment; right under «الأداء».
 *  · `duplicates`  — (P4-8) «قواعد المكرر»: the window and the duplicates rules; right under `start`, in both modes.
 *  · `start`       — (P6b-1) «ابدأ بسرعة»: the default rules and «اقترح عليّ»; the first region under the body, in both modes.
 */
export const SHELL_SLOTS = ['builderCard', 'library', 'summary', 'saveBar', 'banner', 'versions', 'performance', 'dryRun', 'analysis', 'start', 'duplicates'] as const;
export type ShellSlot = (typeof SHELL_SLOTS)[number];

/*
 * RE4c — THE `pro` SLOT. Not a region among the ones above: it takes the place of the whole body, so the shell has it as its own typed prop (`pro?: ReactNode`, `null` by default) and draws it only
 * when `proEditorWired` is true and the saved per-user mode is «محترف» (`RulesEditorShell`). `EngineEditorMount` passes its `pro` prop straight through; RE4f fills it with `pro/ProEditor`.
 */
