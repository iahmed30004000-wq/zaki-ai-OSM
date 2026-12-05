import { REPORT_TTL_MS, heavyOnce } from '@/lib/heavy-lane';
import { requireSystemToken } from '@/lib/v1/system-token';
import { requestIdOf, v1ErrorResponse, v1Ok } from '@/lib/v1/door';
import { readCommandRange, readCommandSnapshot } from '@/lib/v1/command';

/**
 * GET /api/v1/command/snapshot?from=YYYY-MM-DD&to=YYYY-MM-DD
 *
 * «What does the OMS know, in numbers, for these days?» — Zaki Command's one read. `{ system, version, generated_at, range, data }`
 * and nothing more: aggregates only, no customer, no order id, no staff name. Every rule lives in `src/lib/v1/command*.ts`, and the
 * map from each block to the screen it equals is in `docs/ops/COMMAND-DOOR.md`.
 *
 * Its own scope, `command.read`: a key made for any other system cannot read it, and the key made for this one reads nothing else.
 * Read only — there is no write here, no model and no call to any other system. The range is capped at 100 days.
 *
 * It runs in the reports' lane and is kept a minute per (company, range): a snapshot reads many tables, and a caller that asks
 * twice in a minute is answered by the first computation instead of starting a second.
 */
export async function GET(req: Request) {
  const requestId = requestIdOf(req);
  try {
    const caller = await requireSystemToken(req, 'command.read');
    const { searchParams } = new URL(req.url);

    const range = readCommandRange(searchParams.get('from'), searchParams.get('to'));
    const snapshot = await heavyOnce(['command-snapshot', caller.companyId, range.from, range.to].join('|'), REPORT_TTL_MS, () =>
      readCommandSnapshot({ companyId: caller.companyId, range, now: new Date() })
    );
    return v1Ok(requestId, snapshot);
  } catch (error) {
    return v1ErrorResponse(requestId, error);
  }
}
