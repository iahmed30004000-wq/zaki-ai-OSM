'use client';

import React, { useState } from 'react';
import { Select } from '@/components/ui/Input';
import { useRegions } from '@/hooks/useRegions';
import type { SaveResult } from '../InlineOrderEdit';
import { SaveLine } from './SaveLine';

/**
 * المحافظة — a select of the country's active regions (card v2, Part 5). Choosing one saves it at once through the screen's PATCH (the door clears the area of the old governorate
 * and the fee is read again, as it is today). 16px, 44px high.
 */
export function GovernorateField({ regionId, save }: { regionId: string | null; save: (patch: { regionId: string }) => Promise<SaveResult> }) {
  const { regions } = useRegions();
  const [said, setSaid] = useState<SaveResult | null>(null);
  const [value, setValue] = useState(regionId ?? '');
  return (
    <div data-field="GOVERNORATE" className="space-y-1">
      <Select
        label="المحافظة"
        value={value}
        onChange={async (e) => {
          const next = e.target.value;
          setValue(next);
          if (!next) return;
          setSaid(await save({ regionId: next }));
        }}
      >
        <option value="">— اختاري المحافظة —</option>
        {regions.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
      </Select>
      <SaveLine said={said} />
    </div>
  );
}
