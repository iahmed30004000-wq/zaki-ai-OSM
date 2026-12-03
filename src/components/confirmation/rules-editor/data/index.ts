/** The editor's data layer (RE3b): the typed client of the two read doors, the hooks, the shapes and the words of a failure. No UI. */
export { LIBRARY_URL, OPTIONS_URL, optionsOf, readLibrary, readOptions } from './client';
export type { Loaded } from './client';
export { FAILURE_WORDS, failureOf } from './errors';
export type { Failure, FailureKind } from './errors';
export { useEditorLibrary, useEditorOptions } from './hooks';
export type { Loadable, LoadedHook } from './hooks';
export type { FieldOptions, LibraryAccess, LibraryAnswer, LibraryAssignment, OptionValue, OptionsAnswer } from './types';
