import styles from '../editor.module.css';
import { ReadOnlyNotice } from './sections/ReadOnlyNotice';
import { TodaySection } from './sections/TodaySection';
import { PeopleSection } from './sections/PeopleSection';
import { ComposerSection } from './sections/ComposerSection';
import { OrderSection } from './sections/OrderSection';

/**
 * THE SIMPLE EDITOR (RE3a) — the frame, and the fixed order of its sections: the read-only notice (for whoever may only read), today, the people bound, the composer of a new
 * rule, the order. Each section is a file of its own that one later PR replaces whole (RE3c · RE3c · RE3c · RE3d · RE3e); this frame does not change when they do.
 * Reachable only when the store's `editor.simple` switch is ON — the mount loads it lazily (its stylesheet is a chunk of its own).
 */
export function SimpleEditor() {
  return (
    <div className={styles.stack} dir="rtl" data-testid="rules-editor-simple">
      <ReadOnlyNotice />
      <TodaySection />
      <PeopleSection />
      <ComposerSection />
      <OrderSection />
    </div>
  );
}
