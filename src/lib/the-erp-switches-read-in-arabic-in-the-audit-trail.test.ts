import { describe, expect, it } from 'vitest';
import { describeAction, entityLabel } from './audit-view';

/** The owner's two ERP switches are audited (S26c-5); the trail must read them in Arabic, never as a code. */
describe('the audit trail names the ERP switches in Arabic', () => {
  it.each([['ERP_LINK_SWITCH', 'Company'], ['ERP_COUNTER_MODE', 'Country']])('%s', (action, entity) => {
    const said = describeAction(action, entity);
    expect(said).not.toMatch(/[A-Z_]{4,}/);
    expect(entityLabel(entity)).not.toMatch(/^[A-Za-z]+$/);
    expect(said).toMatch(/[\u0600-\u06FF]/);
  });
});
