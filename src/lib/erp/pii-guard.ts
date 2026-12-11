/**
 * NOTHING ABOUT A CUSTOMER LEAVES THROUGH THE ERP'S DOORS.
 *
 * The ERP is a stock-and-money ledger: it needs ids, the names of stores and products, counts and amounts — never who bought. This walks
 * everything that is about to be written to the outbox or sent from a door and refuses a KEY that names a customer or a way to reach
 * one. It reads keys only (a value cannot be told from a store's name by looking), so the second half of the rule is that the readers in
 * `registry.ts` never select a customer column in the first place — `the-erp-door-holds-no-customer.test.ts` proves both.
 */
const FORBIDDEN =
  /(^|_)(customer|customers|client|buyer|phone|phones|mobile|whatsapp|address|addresses|email|receiver|recipient|fullname|firstname|lastname|nationalid|ip)(_|$)/i;

/** camelCase and kebab-case read as snake_case, so `customerName` and `customer-name` are caught like `customer_name`. */
function snake(key: string): string {
  return key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/-/g, '_').toLowerCase();
}

/** The paths of every key that names a customer, in `a.b[0].c` form. Empty when the value is clean. */
export function customerKeysIn(value: unknown, path = ''): string[] {
  if (Array.isArray(value)) return value.flatMap((v, i) => customerKeysIn(v, `${path}[${i}]`));
  if (!value || typeof value !== 'object') return [];
  const out: string[] = [];
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const here = path ? `${path}.${k}` : k;
    if (FORBIDDEN.test(snake(k))) out.push(here);
    out.push(...customerKeysIn(v, here));
  }
  return out;
}

export class CustomerDataInErpPayload extends Error {
  constructor(readonly paths: string[]) {
    super(`a customer field is in an ERP payload: ${paths.join(', ')}`);
    this.name = 'CustomerDataInErpPayload';
  }
}

/** Throws (naming the paths, never a value) when a key names a customer. */
export function assertNoCustomer(value: unknown): void {
  const paths = customerKeysIn(value);
  if (paths.length) throw new CustomerDataInErpPayload(paths);
}
