'use client';

import React from 'react';
import { useCan } from '@/hooks/useCan';
import { ModeIndicator } from './mode/ModeIndicator';

/**
 * «شغّال هلّق: …» for the people who may read it: owner and supervisor (spec 2.3). The mode door asks `confirmation.rules_view`, or
 * `confirmation.supervise` + `team.monitor`; an agent holds none of those, so nothing is drawn for her and no request is made.
 * Courtesy only — the door refuses anyone else.
 */
export function ModeIndicatorGate() {
  const rules = useCan('confirmation.rules_view');
  const supervise = useCan('confirmation.supervise');
  const monitor = useCan('team.monitor');
  if (!rules && !(supervise && monitor)) return null;
  return <ModeIndicator />;
}
