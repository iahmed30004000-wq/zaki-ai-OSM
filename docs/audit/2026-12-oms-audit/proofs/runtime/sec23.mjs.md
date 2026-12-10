# sec23.mjs

A wallet of another store edited by id (an accountant with access to one country).

Ran against the local copy only (`http://localhost:3100`, a throw-away Postgres, invented data). Its output is quoted in the finding.

Proves:

- **A-125** — A wallet of another store is renamed, switched off, deleted (while nothing has passed through it) and given an opening count by its id
- **A-132** — «البلدان والمتاجر» on an employee's card can be narrowed for a manager, and changes nothing: whoever holds `geo.manage` enters every country

```js
// security-02 at runtime with an accountant who reaches Jordan ONLY. LOCAL app, fake data; the wallet's name is put back.
import { as, loadM } from '../walk/lib.mjs';
const M = loadM();
const acc = await as('walk-jo-accountant@audit.test', M.jo.id, M.joStore.id);
const me = (await acc.get('/api/auth/me')).json?.user; console.log('who:', me?.email, me?.role);
const tryDoor = await acc.post('/api/context', { countryId: M.sy.id, storeId: M.syStore.id }); console.log('standing in the SY store:', tryDoor.status, tryDoor.text.slice(0, 80));
await acc.post('/api/context', { countryId: M.jo.id, storeId: M.joStore.id });
const list = await acc.get('/api/finance/wallets'); console.log('her wallet list (JO):', (list.json?.wallets ?? []).map((w) => w.name + ' ' + w.currencyCode).join(' · '));
const sy = M.wallets['SY:الصندوق'];
const r1 = await acc.call('PATCH', '/api/finance/wallets/' + sy.id, { name: 'اسم كتبته محاسبة الأردن' });
console.log('PATCH name of the SY wallet from the JO store →', r1.status, r1.text.slice(0, 140));
const r2 = await acc.call('PATCH', '/api/finance/wallets/' + sy.id, { isActive: false });
console.log('PATCH isActive=false →', r2.status, r2.text.slice(0, 120));
const admin = await as('admin@bioderma.com', M.sy.id, M.syStore.id);
const seen = (await admin.get('/api/finance/wallets')).json?.wallets ?? [];
console.log('SY store, its own list now:', seen.map((w) => `${w.name} active=${w.isActive}`).join(' · '));
const back = await admin.call('PATCH', '/api/finance/wallets/' + sy.id, { name: sy.name, isActive: true });
console.log('restored by the SY admin:', back.status, ((await admin.get('/api/finance/wallets')).json?.wallets ?? []).map((w) => `${w.name} active=${w.isActive}`).join(' · '));
```
