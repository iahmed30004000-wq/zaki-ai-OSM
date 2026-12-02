/** The mount only. The editors are loaded lazily by it and are deliberately NOT exported here (a re-export would pull them into the first load). */
export { RulesEditorMount, pickEditor, type RulesEditorKind, type RulesEditorSwitches } from './RulesEditorMount';
