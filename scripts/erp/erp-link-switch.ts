/**
 * THE ERP LINK SWITCH, FROM THE COMMAND LINE (step S23).
 *
 *   node --import tsx scripts/erp/erp-link-switch.ts status
 *   node --import tsx scripts/erp/erp-link-switch.ts on  --yes [--company <id>]
 *   node --import tsx scripts/erp/erp-link-switch.ts off --yes [--company <id>]
 *
 * `status` reads and prints, nothing else. `on` / `off` change ONE row of `system_settings` (`erp.link:<companyId>`) and need `--yes`:
 * with it on, the order system starts writing the registry facts the «الإدارة العامة» app reads; with it off (the default) it writes none.
 * It changes no order, no stock, no money. Run it on the test copy first. `on` / `off` ALWAYS need `--company <id>` and print the database host they are about
 * to write to (no credentials) before writing; `--by <name>` records who did it.
 */
import { db } from '../../src/lib/db';
import { logAudit } from '../../src/lib/audit';
import { erpLinkSwitch, setErpLinkSwitch } from '../../src/lib/erp/switch';

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const flag = (n: string) => rest.includes(`--${n}`);
  const valueOf = (n: string) => (rest.includes(`--${n}`) ? rest[rest.indexOf(`--${n}`) + 1] : undefined);
  const companyArg = valueOf('company');
  if (rest.includes('--company') && (!companyArg || companyArg.startsWith('--'))) throw new Error('--company needs an id');
  const by = valueOf('by');
  if (!['status', 'on', 'off'].includes(cmd ?? '')) {
    console.error('usage: erp-link-switch.ts status | on --yes | off --yes   [--company <id>]');
    process.exit(2);
  }
  const companies = await db.company.findMany({ select: { id: true, name: true }, orderBy: { createdAt: 'asc' } });
  const chosen = companyArg ? companies.filter((c) => c.id === companyArg) : companies;
  if (chosen.length === 0) throw new Error('no such company');
  if (cmd !== 'status') {
    if (!companyArg) throw new Error('on / off need --company <id>');
    if (!flag('yes')) throw new Error('refusing to change the switch without --yes');
    let host = '?';
    try { host = new URL(process.env.DATABASE_URL ?? '').host; } catch { /* unreadable: shown as ? */ }
    console.log(`writing to the database at ${host}`);
  }
  for (const c of chosen) {
    if (cmd !== 'status') {
      const was = await setErpLinkSwitch(c.id, cmd === 'on', `script:${(by ?? 'unknown').slice(0, 40)}`);
      // the script's changes are on the audit trail too (no user: `by` says who)
      if (was !== (cmd === 'on')) await logAudit({ companyId: c.id, userId: null, action: 'ERP_LINK_SWITCH', entity: 'Company', entityId: c.id, previousData: { on: was }, newData: { on: cmd === 'on', by: (by ?? 'unknown').slice(0, 40), via: 'script' } });
    }
    console.log(`${c.name} (${c.id}): ${(await erpLinkSwitch(db, c.id)) ? 'ON' : 'OFF'}`);
  }
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
