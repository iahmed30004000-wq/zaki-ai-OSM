'use client';

import React from 'react';
import { useApp } from '@/context/AppContext';
import { userCan } from '@/lib/can';
import { ModeIndicator } from './mode/ModeIndicator';

/**
 * «شغّال هلّق: …» for the people who may read it: owner and supervisor (spec 2.3). The mode door asks `confirmation.rules_view`, or
 * `confirmation.supervise` + `team.monitor`; an agent holds none of those, so nothing is drawn for her and no request is made.
 * Courtesy only — the door refuses anyone else. Outside an AppProvider (no session to read) it draws nothing rather than throwing.
 */
function useSession() {
  try {
    return useApp().currentUser;
  } catch {
    return null;
  }
}

export function ModeIndicatorGate() {
  const user = useSession();
  if (!user) return null;
  const may = userCan(user, 'confirmation.rules_view') || (userCan(user, 'confirmation.supervise') && userCan(user, 'team.monitor'));
  return may ? <ModeIndicator /> : null;
}
