/**
 * A WHEEL OVER A FOCUSED NUMBER BOX DOES NOT CHANGE THE NUMBER (A-135, audit F-49).
 *
 * A browser takes the mouse wheel over a FOCUSED `type="number"` box as «one step up / down»: a treasurer types 250, rolls
 * the wheel to scroll the long dialog with the pointer still on the box, nothing scrolls, and 249 is saved. Measured in
 * Chrome by the audit: focused 250 → 249 on one notch; unfocused it stays 250 and the page scrolls; with the box blurred
 * on the wheel it stays 250. So the box lets go of the focus on the wheel, and the wheel scrolls the page as it does
 * everywhere else. A figure changes only by typing.
 *
 * The kit's `Input` does it for every number box it draws (and re-exports this); a box written by hand carries
 * `onWheel={blurOnWheel}`, and `a-wheel-never-changes-a-number.test.tsx` fails on a number box that has neither. Only a
 * number box is let go: the wheel changes nothing in a text box, and taking her focus away there would only lose her place.
 *
 * No imports, on purpose: twenty-odd screens carry it, some on first-load budgets («طلباتي»), and it must weigh only itself.
 */
export function blurOnWheel(e: { currentTarget: HTMLInputElement }): void {
  const box = e.currentTarget;
  if (box.type === 'number' && box.ownerDocument.activeElement === box) box.blur();
}
