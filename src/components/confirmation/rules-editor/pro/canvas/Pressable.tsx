'use client';

import React from 'react';

type Props = Omit<React.HTMLAttributes<HTMLDivElement>, 'onClick' | 'role'> & {
  pressed: boolean;
  /** `additive`: shift was held. */
  onPress: (additive: boolean) => void;
};

/**
 * A PRESSABLE SURFACE THE KIT'S `Button` IS NOT (RE4c): a rule block drawn at the geometry's pixel, a phone row that holds a sentence and a conflict, a chip. `role="button"` with the keyboard a button has —
 * Enter and Space press it — and `aria-pressed` for «selected». The kit's `Button` is used for every plain control (the rail, «ملاءمة»).
 */
export const Pressable = React.forwardRef<HTMLDivElement, Props>(function Pressable({ pressed, onPress, onKeyDown, children, ...rest }, ref) {
  return (
    <div
      {...rest}
      ref={ref}
      role="button"
      tabIndex={rest.tabIndex ?? 0}
      aria-pressed={pressed}
      onClick={(e) => onPress(e.shiftKey)}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.defaultPrevented || e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onPress(e.shiftKey);
        }
      }}
    >
      {children}
    </div>
  );
});
