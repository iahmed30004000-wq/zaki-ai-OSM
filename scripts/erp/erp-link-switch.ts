/**
 * THE ERP LINK SWITCH, FROM THE COMMAND LINE (step S23).
 *
 *   node --import tsx scripts/erp/erp-link-switch.ts status
 *   node --import tsx scripts/erp/erp-link-switch.ts on  --yes [--company <id>]
 *   node --import tsx scripts/erp/erp-link-switch.ts off --yes [--company <id>]
 *
 * `status` reads and prints, nothing else. `on` / `off` change ONE row of `system_settings` (`erp.link:<companyId>`) and need `--yes`:
 * with it on, the order system starts writing the registry facts the «الإدارة العامة» app reads; with it off (the default) it writes none.
 * It changes no order, no stock, no money. Run it on the test copy first. With more than one company `--company` is required.
 */
import { db } from '../../src/lib/db';
import { erpLinkSwitch, setErpLinkSwitch } from '../../src/lib/erp/switch';

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const flag = (n: string) => rest.includes(`--${n}`);
  const companyArg = rest.includes('--company') ? rest[rest.indexOf('--company') + 1] : undefined;
  if (!['status', 'on', 'off'].includes(cmd ?? '')) {
    console.error('usage: erp-link-switch.ts status | on --yes | off --yes   [--company <id>]');
    process.exit(2);
  }
  const companies = await db.company.findMany({ select: { id: true, name: true }, orderBy: { createdAt: 'asc' } });
  const chosen = companyArg ? companies.filter((c) => c.id === companyArg) : companies;
  if (chosen.length === 0) throw new Error('no such company');
  if (cmd !== 'status' && chosen.length > 1) throw new Error('more than one company: pass --company <id>');
  for (const c of chosen) {
    if (cmd !== 'status') {
      if (!flag('yes')) throw new Error('refusing to change the switch without --yes');
      await setErpLinkSwitch(c.id, cmd === 'on', null);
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
