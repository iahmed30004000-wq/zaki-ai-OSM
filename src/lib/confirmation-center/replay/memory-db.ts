/**
 * ═══════════════════════════════════════════════════════════════════════
 * A DATABASE IN MEMORY FOR THE SEVEN-DAY PULL REPLAY (test support only — nothing in the app imports it).
 *
 * It answers the very query objects the pull door and the contact door send Prisma, with PostgreSQL's reading of them: three-valued logic around NULL, NULLs
 * last in an ascending order and first in a descending one, an empty `OR` matching nothing.
 *
 * IT IS STRICT, ON PURPOSE. Several reads of the pull swallow an error and fall back («أولوية الطابور», the routing filter, the store's own order), so a double
 * that quietly answered «nothing» to a question it does not understand would freeze a golden of the FALLBACK. Every unknown table, field or operator is thrown AND
 * written to `faults`; the replay fails unless that list is empty. A query the engine starts asking tomorrow therefore fails loudly, and is added here.
 * ═══════════════════════════════════════════════════════════════════════
 */

// A double of a query language: its values are whatever a query holds.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

interface Relation {
  table: string;
  many: boolean;
  /** many: the child's column holding the parent's id · one: the parent's column holding the child's id. */
  key: string;
  /** A one-to-one read from the other side: the CHILD's column holds the parent's id, and at most one row answers. */
  inverse?: boolean;
}

interface Model {
  /** Every column, with what a new row holds when the writer does not say. */
  columns: Row;
  relations?: Record<string, Relation>;
}

const many = (table: string, key: string): Relation => ({ table, many: true, key });
const one = (table: string, key: string): Relation => ({ table, many: false, key });
const soleChild = (table: string, key: string): Relation => ({ table, many: false, key, inverse: true });
const cols = (names: string, defaults: Row = {}): Row => ({ ...Object.fromEntries(names.split(' ').map((n) => [n, null])), ...defaults });

const MODELS: Record<string, Model> = {
  order: {
    columns: cols(
      'id companyId storeId orderNumber merchantRef customerId createdAt productId channelId regionId totalAmount currency deliveryAddress deliveryArea claimedById claimedAt currentOwnerId assignedToId assignedAt postponedUntil nextFollowUpAt postponePreferredTime followUpReason followUpStatus rejectionReason confirmedById moderatorId createdById replacesOrderId shippedAt shippingBatchId trackingNumber labelPrintedAt winbackListAt winbackListUserId winbackListSince source offerId quantity freeQuantity sellingPrice discountAmount deliveryFee shippingCost priceIncludesDelivery estimatedCostOfGoods winbackTerms productNameSnapshot deliveryFailureReason deliveryProviderId returnReason confirmedAt postponeCount customerNotes updatedAt',
      { signatureStatus: 'UNSIGNED', version: 1, status: 'NEW', confirmationStatus: 'NEW', shippingStatus: 'NOT_READY' }
    ),
    relations: {
      contactAttempts: many('orderContactAttempt', 'orderId'),
      claimHistory: many('orderClaimHistory', 'orderId'),
      statusLogs: many('orderStatusLog', 'orderId'),
      items: many('orderItem', 'orderId'),
      addOns: many('orderAddOn', 'orderId'),
      issues: many('orderIssue', 'orderId'),
      channel: one('orderChannel', 'channelId'),
      assignee: one('user', 'assignedToId'),
      customer: one('customer', 'customerId'),
      replaces: one('order', 'replacesOrderId'),
      // «طلباتي» prints these on every card.
      notes: many('orderNote', 'orderId'),
      moderator: one('user', 'moderatorId'),
      createdBy: one('user', 'createdById'),
      region: one('region', 'regionId'),
      store: one('store', 'storeId'),
      returnReceipt: soleChild('returnReceipt', 'orderId'),
      // the card's «مرتجع» lines: the courier's name (Part 4).
      deliveryProvider: one('deliveryProvider', 'deliveryProviderId'),
    },
  },
  orderContactAttempt: {
    columns: cols('id companyId orderId employeeId employeeRole attemptNumber contactMethod result note nextFollowUpAt durationSeconds createdAt'),
    relations: { order: one('order', 'orderId'), employee: one('user', 'employeeId') },
  },
  orderClaimHistory: { columns: cols('id companyId orderId userId action reason metadata createdAt'), relations: { order: one('order', 'orderId') } },
  orderStatusLog: { columns: cols('id companyId orderId statusType previousValue newValue changedById changedByRole note createdAt'), relations: { order: one('order', 'orderId'), changer: one('user', 'changedById') } },
  orderActivity: { columns: cols('id companyId orderId userId action previousStatus newStatus metadata createdAt'), relations: { order: one('order', 'orderId') } },
  orderIssue: { columns: cols('id companyId orderId status createdAt'), relations: { order: one('order', 'orderId') } },
  orderItem: { columns: cols('id companyId orderId productId productName quantity freeQuantity unitPrice discountShare lineTotal addedById addedStage variantSummary createdAt reservedQty') },
  orderNote: { columns: cols('id companyId orderId authorId kind body createdAt') },
  /** The win-back price at the pick asks which products are live. */
  product: { columns: cols('id companyId storeId status') },
  orderAddOn: { columns: cols('id orderId productId productName quantity total') },
  orderChannel: { columns: cols('id kind name') },
  returnReceipt: { columns: cols('id companyId orderId inspectedAt stockRestored receivedQty damagedQty missingQty') },
  deliveryProvider: { columns: cols('id name') },
  region: { columns: cols('id name') },
  customer: { columns: cols('id fullName phone rawPhone altPhone city address winbackNeverAt totalOrders') },
  /** The auto-drop reads only the order prefix of the store's country (RE2d proof). */
  country: { columns: cols('id orderPrefix') },
  /** The backlog release's day ledger reads its own audit lines (RE2e proof). */
  auditLog: { columns: cols('id companyId userId action entity entityId previousData newData createdAt') },
  notification: { columns: cols('id companyId storeId userId type title message titleAr messageAr link entity entityId severity data metadata isRead createdAt priority dedupeKey') },
  company: { columns: cols('id settings') },
  store: { columns: cols('id countryId isTest') },
  user: { columns: cols('id companyId name role status shiftStart shiftEnd restDays') },
  attendanceMark: { columns: cols('id companyId userId kind at createdAt') },
  confirmationRule: {
    columns: cols(
      'id companyId storeId name kind userIds jobRoleIds excludeShiftRoleIds productId channelKind phase hoursFrom hoursTo effectiveFrom effectiveTo isActive payload createdAt createdById updatedAt'
    ),
  },
  confirmationJobRole: {
    columns: cols('id companyId storeId name isActive'),
    relations: { members: many('confirmationJobRoleMember', 'roleId'), shifts: many('confirmationJobRoleShift', 'roleId') },
  },
  // `roleId` is what the routing reads carry; `jobRoleId` and the relation are the real column and relation the rules engine's desk read (`rules-engine/desk.ts`) asks.
  confirmationJobRoleMember: { columns: cols('id companyId roleId jobRoleId userId'), relations: { jobRole: one('confirmationJobRole', 'jobRoleId') } },
  confirmationShift: { columns: cols('id companyId jobRoleId userId weekday hoursFrom hoursTo'), relations: { jobRole: one('confirmationJobRole', 'jobRoleId') } },
  confirmationJobRoleShift: { columns: cols('id companyId roleId userId weekday hoursFrom hoursTo') },
};

type Tri = true | false | null;
const any = (xs: Tri[]): Tri => (xs.includes(true) ? true : xs.includes(null) ? null : false);
const negate = (x: Tri): Tri => (x === null ? null : !x);

const comparable = (v: unknown): unknown => (v instanceof Date ? v.getTime() : v);

export interface MemoryOptions {
  /** Rows an `orderBy` cannot tell apart come out in the opposite order — PostgreSQL promises none, so a result that moves with this was never decided. */
  reverseTies?: boolean;
  /** A SABOTAGE for the replay's own test: every «oldest first» pick of one order answers the newest. */
  newestFirstPick?: boolean;
}

export function memoryDb(options: MemoryOptions = {}) {
  const tables = new Map<string, Row[]>(Object.keys(MODELS).map((name) => [name, []]));
  /** table → foreign key column → parent id → its rows. A row's parent never changes. */
  const children = new Map<string, Map<string, Row[]>>();
  const byId = new Map<string, Map<unknown, Row>>(Object.keys(MODELS).map((name) => [name, new Map()]));
  const faults: string[] = [];
  let ids = 0;

  const fault = (what: string): never => {
    faults.push(what);
    throw new Error(`memory-db: ${what}`);
  };
  const modelOf = (table: string): Model => MODELS[table] ?? fault(`unknown table «${table}»`);

  function childRows(table: string, key: string, parent: unknown): Row[] {
    const name = `${table}.${key}`;
    let index = children.get(name);
    if (!index) {
      index = new Map();
      for (const row of tables.get(table)!) index.set(row[key], [...(index.get(row[key]) ?? []), row]);
      children.set(name, index);
    }
    return index.get(parent as string) ?? [];
  }

  function related(row: Row, rel: Relation): Row[] {
    if (rel.many) return childRows(rel.table, rel.key, row.id);
    if (rel.inverse) return childRows(rel.table, rel.key, row.id).slice(0, 1);
    const hit = row[rel.key] === null ? undefined : byId.get(rel.table)!.get(row[rel.key]);
    return hit ? [hit] : [];
  }

  function insert(table: string, data: Row): Row {
    const model = modelOf(table);
    const row: Row = { ...model.columns };
    for (const [key, value] of Object.entries(data)) {
      if (!(key in model.columns)) fault(`write of unknown column ${table}.${key}`);
      if (value !== undefined) row[key] = value;
    }
    if (row.id === null) row.id = `${table}-${++ids}`;
    if ('createdAt' in model.columns && row.createdAt === null) row.createdAt = new Date();
    tables.get(table)!.push(row);
    byId.get(table)!.set(row.id, row);
    for (const [name, index] of children) {
      const [t, key] = name.split('.');
      if (t === table) index.set(row[key], [...(index.get(row[key]) ?? []), row]);
    }
    return row;
  }

  /* ── a filter is read ONCE per query into a function of a row: every name is checked then, whether or not a row ever reaches it ── */
  type Test = (row: Row) => Tri;
  const ALWAYS: Test = () => true;

  /** `all` of several tests, stopping at the first false. */
  function allOf(tests: Test[]): Test {
    if (tests.length === 0) return ALWAYS;
    if (tests.length === 1) return tests[0];
    return (row) => {
      let unknown = false;
      for (let i = 0; i < tests.length; i++) {
        const answer = tests[i](row);
        if (answer === false) return false;
        if (answer === null) unknown = true;
      }
      return unknown ? null : true;
    };
  }
  const anyOf = (tests: Test[]): Test => (row) => any(tests.map((t) => t(row)));

  function compile(table: string, where: Row | null | undefined): Test {
    if (!where) return ALWAYS;
    const model = modelOf(table);
    /** The plain columns first: most rows are turned away by one of them. */
    const cheap: Test[] = [];
    const groups: Test[] = [];
    const relations: Test[] = [];
    for (const [key, cond] of Object.entries(where)) {
      if (cond === undefined) continue;
      if (key === 'AND' || key === 'OR' || key === 'NOT') {
        const parts = ([] as Row[]).concat(cond).map((w) => compile(table, w));
        const either = anyOf(parts);
        groups.push(key === 'AND' ? allOf(parts) : key === 'OR' ? either : (row) => negate(either(row)));
        continue;
      }
      const rel = model.relations?.[key];
      if (rel) {
        relations.push(compileRelation(table, key, rel, cond as Row | null));
        continue;
      }
      if (!(key in model.columns)) fault(`filter on unknown column ${table}.${key}`);
      const value = compileValue(table, key, cond);
      cheap.push((row) => value(row[key]));
    }
    return allOf([...cheap, ...groups, ...relations]);
  }

  function compileRelation(table: string, key: string, rel: Relation, cond: Row | null): Test {
    const count = (rows: Row[], test: Test) => {
      let n = 0;
      for (let i = 0; i < rows.length; i++) if (test(rows[i]) === true) n++;
      return n;
    };
    if (!rel.many) {
      if (cond === null) return (row) => related(row, rel).length === 0;
      const op = 'is' in cond ? 'is' : 'isNot' in cond ? 'isNot' : null;
      const inner = (op ? cond[op] : cond) as Row | null;
      if (inner === null) return (row) => related(row, rel).length === (op === 'is' ? 0 : 1);
      const test = compile(rel.table, inner);
      return (row) => count(related(row, rel), test) === (op === 'isNot' ? 0 : 1);
    }
    return allOf(
      Object.entries(cond ?? {}).map(([op, w]): Test => {
        const test = compile(rel.table, w as Row);
        if (op === 'some') return (row) => count(related(row, rel), test) > 0;
        if (op === 'none') return (row) => count(related(row, rel), test) === 0;
        if (op === 'every') return (row) => count(related(row, rel), test) === related(row, rel).length;
        return fault(`unknown list operator «${op}» on ${table}.${key}`);
      })
    );
  }

  /** One column's condition. The column's value is never `undefined`: a new row holds every column. */
  function compileValue(table: string, key: string, cond: unknown): (value: unknown) => Tri {
    if (cond === null) return (v) => v === null;
    if (cond instanceof Date || typeof cond !== 'object') {
      const wanted = comparable(cond);
      return (v) => (v === null ? null : comparable(v) === wanted);
    }
    const tests = Object.entries(cond as Row)
      .filter(([, arg]) => arg !== undefined)
      .map(([op, arg]): ((value: unknown) => Tri) => {
        if (op === 'equals') return compileValue(table, key, arg);
        if (op === 'not') {
          if (arg === null) return (v) => v !== null;
          const inner = compileValue(table, key, arg);
          return (v) => negate(inner(v));
        }
        if (op === 'mode') return () => true; // read with `contains` below
        if (op === 'contains') {
          const fold = (x: unknown) => ((cond as Row).mode === 'insensitive' ? String(x).toLowerCase() : String(x));
          return (v) => (v === null ? null : fold(v).includes(fold(arg)));
        }
        if (op === 'in' || op === 'notIn') {
          const list = new Set((arg as unknown[]).map(comparable));
          if (list.size === 0) return () => op === 'notIn';
          return (v) => (v === null ? null : list.has(comparable(v)) === (op === 'in'));
        }
        const y = comparable(arg) as number | string;
        if (op === 'gt') return (v) => (v === null ? null : (comparable(v) as number | string) > y);
        if (op === 'gte') return (v) => (v === null ? null : (comparable(v) as number | string) >= y);
        if (op === 'lt') return (v) => (v === null ? null : (comparable(v) as number | string) < y);
        if (op === 'lte') return (v) => (v === null ? null : (comparable(v) as number | string) <= y);
        return fault(`unknown operator «${op}» on ${table}.${key}`);
      });
    return (v) => {
      let unknown = false;
      for (let i = 0; i < tests.length; i++) {
        const answer = tests[i](v);
        if (answer === false) return false;
        if (answer === null) unknown = true;
      }
      return unknown ? null : true;
    };
  }

  /** The rows a filter can possibly name: through an index on a column that never changes once written. */
  const FIXED = ['orderId', 'userId', 'customerId'];
  function candidates(table: string, where: Row | undefined): Row[] {
    if (typeof where?.id === 'string') {
      const hit = byId.get(table)!.get(where.id);
      return hit ? [hit] : [];
    }
    for (const key of FIXED) if (typeof where?.[key] === 'string') return childRows(table, key, where[key]);
    return tables.get(table)!;
  }

  /** The rows of `from` a filter is true of. */
  function passing(table: string, from: Row[], where: Row | undefined): Row[] {
    const test = compile(table, where);
    return from.filter((row) => test(row) === true);
  }

  function ordered(table: string, rows: Row[], orderBy: Row | Row[] | undefined): Row[] {
    const keys = ([] as Row[]).concat(orderBy ?? []).flatMap((o) => Object.entries(o));
    const model = modelOf(table);
    for (const [field] of keys) if (!(field in model.columns)) fault(`order by unknown column ${table}.${field}`);
    const list = options.reverseTies ? [...rows].reverse() : [...rows];
    if (keys.length === 0) return list;
    return list.sort((a, b) => {
      for (const [field, spec] of keys) {
        const dir = typeof spec === 'string' ? spec : (spec as { sort: string }).sort;
        const x = comparable(a[field]) as number | string | null;
        const y = comparable(b[field]) as number | string | null;
        if (x === y) continue;
        // PostgreSQL: NULL sorts as the largest value.
        const natural = x === null ? 1 : y === null ? -1 : x < y ? -1 : 1;
        return dir === 'desc' ? -natural : natural;
      }
      return 0;
    });
  }

  function projected(table: string, row: Row, args: { select?: Row; include?: Row }): Row {
    const model = modelOf(table);
    if (!args.select && !args.include) return { ...row };
    const out: Row = args.select ? {} : { ...row };
    for (const [key, spec] of Object.entries(args.select ?? args.include!)) {
      if (!spec) continue;
      if (key === '_count') {
        out._count = Object.fromEntries(
          Object.entries((spec as { select: Row }).select).map(([name, sub]) => {
            const rel = model.relations?.[name] ?? fault(`count of unknown relation ${table}.${name}`);
            const where = sub === true ? undefined : (sub as { where?: Row }).where;
            return [name, passing(rel.table, related(row, rel), where).length];
          })
        );
        continue;
      }
      const rel = model.relations?.[key];
      if (rel) {
        const sub = (spec === true ? {} : spec) as { select?: Row; include?: Row; where?: Row; orderBy?: Row | Row[]; take?: number };
        let rows = ordered(rel.table, passing(rel.table, related(row, rel), sub.where), sub.orderBy);
        if (sub.take !== undefined) rows = rows.slice(0, sub.take);
        const shaped = rows.map((c) => projected(rel.table, c, sub));
        out[key] = rel.many ? shaped : (shaped[0] ?? null);
        continue;
      }
      if (!(key in model.columns)) fault(`select of unknown column ${table}.${key}`);
      out[key] = row[key];
    }
    return out;
  }

  interface Ask {
    where?: Row;
    orderBy?: Row | Row[];
    take?: number;
    skip?: number;
    distinct?: string[];
    select?: Row;
    include?: Row;
  }

  const ARGUMENTS = ['where', 'orderBy', 'take', 'skip', 'distinct', 'select', 'include'];
  function search(table: string, ask: Ask): Row[] {
    for (const key of Object.keys(ask)) if (!ARGUMENTS.includes(key)) fault(`unknown query argument ${table}.${key}`);
    let rows = ordered(table, passing(table, candidates(table, ask.where), ask.where), ask.orderBy);
    if (ask.distinct) {
      const seen = new Set<string>();
      rows = rows.filter((r) => {
        const k = JSON.stringify(ask.distinct!.map((f) => r[f]));
        return seen.has(k) ? false : (seen.add(k), true);
      });
    }
    if (ask.skip) rows = rows.slice(ask.skip);
    return ask.take === undefined ? rows : rows.slice(0, ask.take);
  }

  function write(table: string, row: Row, data: Row) {
    const model = modelOf(table);
    for (const [key, value] of Object.entries(data)) {
      if (value === undefined) continue;
      if (!(key in model.columns)) fault(`write of unknown column ${table}.${key}`);
      row[key] = value !== null && typeof value === 'object' && 'increment' in value ? row[key] + (value as { increment: number }).increment : value;
    }
  }

  const delegate = (table: string) => ({
    findMany: async (ask: Ask = {}) => search(table, ask).map((r) => projected(table, r, ask)),
    findFirst: async (ask: Ask = {}) => {
      let asked = ask;
      if (options.newestFirstPick && table === 'order' && JSON.stringify(ask.orderBy) === JSON.stringify({ createdAt: 'asc' })) asked = { ...ask, orderBy: { createdAt: 'desc' } };
      const hit = search(table, { ...asked, take: 1 })[0];
      return hit ? projected(table, hit, ask) : null;
    },
    findUnique: async (ask: Ask) => {
      const hit = search(table, { ...ask, take: 1 })[0];
      return hit ? projected(table, hit, ask) : null;
    },
    count: async (ask: Ask = {}) => search(table, ask).length,
    /** «طلباتي» groups the call lines per order: how many (`_count._all`) and the first (`_min`). Nothing else is asked. */
    groupBy: async (ask: { by: string[]; where?: Row; _count?: { _all: true }; _min?: Row }) => {
      for (const key of Object.keys(ask)) if (!['by', 'where', '_count', '_min'].includes(key)) fault(`unknown query argument ${table}.${key}`);
      const mins = Object.keys(ask._min ?? {});
      for (const field of [...ask.by, ...mins]) if (!(field in modelOf(table).columns)) fault(`group by unknown column ${table}.${field}`);
      const groups = new Map<string, Row[]>();
      for (const row of search(table, { where: ask.where })) {
        const key = JSON.stringify(ask.by.map((f) => row[f]));
        groups.set(key, [...(groups.get(key) ?? []), row]);
      }
      return [...groups.values()].map((rows) => ({
        ...Object.fromEntries(ask.by.map((f) => [f, rows[0][f]])),
        ...(ask._count ? { _count: { _all: rows.length } } : {}),
        ...(ask._min ? { _min: Object.fromEntries(mins.map((f) => [f, rows.map((r) => r[f]).filter((v) => v !== null).sort((a, b) => (comparable(a) as number) - (comparable(b) as number))[0] ?? null])) } : {}),
      }));
    },
    create: async (ask: { data: Row; include?: Row; select?: Row }) => projected(table, insert(table, ask.data), ask),
    createMany: async (ask: { data: Row | Row[] }) => {
      const rows = ([] as Row[]).concat(ask.data);
      for (const data of rows) insert(table, data);
      return { count: rows.length };
    },
    update: async (ask: { where: Row; data: Row; select?: Row }) => {
      const hit = search(table, { where: ask.where })[0] ?? fault(`update of a missing ${table}`);
      write(table, hit, ask.data);
      return projected(table, hit, ask);
    },
    deleteMany: async (ask: { where?: Row }) => {
      const hits = search(table, { where: ask.where });
      for (const hit of hits) {
        tables.get(table)!.splice(tables.get(table)!.indexOf(hit), 1);
        byId.get(table)!.delete(hit.id);
      }
      if (hits.length) children.clear();
      return { count: hits.length };
    },
    updateMany: async (ask: { where?: Row; data: Row }) => {
      const hits = search(table, { where: ask.where });
      for (const hit of hits) write(table, hit, ask.data);
      return { count: hits.length };
    },
  });

  const delegates = Object.fromEntries(Object.keys(MODELS).map((name) => [name, delegate(name)]));
  const client: Row = new Proxy(
    {
      ...delegates,
      /** The pull's per-customer advisory lock: one process, nothing to wait for. */
      $executeRaw: async () => 0,
      $transaction: async (run: (tx: unknown) => Promise<unknown>) => run(client),
    } as Row,
    {
      get(target, name) {
        if (typeof name !== 'string' || name in target || name === 'then') return target[name as string];
        return fault(`unknown table or call «${name}»`);
      },
    }
  );

  return {
    client,
    faults,
    insert,
    /** The stored rows themselves, in the order they were written — for the replay's own bookkeeping, never for the engine. */
    rows: (table: string): Row[] => tables.get(table) ?? fault(`unknown table «${table}»`),
    row: (table: string, id: string): Row => byId.get(table)?.get(id) ?? fault(`no ${table} «${id}»`),
    write,
  };
}

export type MemoryDb = ReturnType<typeof memoryDb>;
