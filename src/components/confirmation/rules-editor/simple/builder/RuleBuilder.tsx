'use client';

import React from 'react';
import { useEditorOptions } from '../../data';
import { useLibrarySelection } from '../library';
import type { EngineEditor } from '../state';
import { RuleBuilderCard } from './RuleBuilderCard';

/**
 * THE BUILDER AS THE MOUNT DRAWS IT (RE3c2): the card plus the live options of the store. A reader without `rules_edit` gets no builder at all (`null`, so the shell draws no region);
 * options that did not load leave the filters and the sources empty — the rest of the card works, and nothing is invented in their place.
 */
export function RuleBuilder({ editor, selectedRuleId }: { editor: EngineEditor; selectedRuleId?: string | null }) {
  const options = useEditorOptions();
  // The rule picked in the library (RE3d) opens here; a prop, when given, wins.
  const picked = useLibrarySelection().selectedRuleId;
  if (!editor.canEdit) return null;
  return <RuleBuilderCard editor={editor} options={options.state === 'ready' ? options.data : null} selectedRuleId={selectedRuleId ?? picked} />;
}
