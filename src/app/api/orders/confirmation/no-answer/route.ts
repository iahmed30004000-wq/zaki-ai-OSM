import { NextResponse } from 'next/server';
import { requireContext } from '@/lib/geo-context';
import { can } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { getDateRange } from '@/lib/analytics';
import { reportDayZoneOf } from '@/lib/store-day-switch';
import { lastStoreDays } from '@/lib/store-day';
import { endOfLocalDay, localDayKey, startOfLocalDay } from '@/lib/local-day';
import {
  REPORT_DEFAULT_DAYS,
  STUCK_BUSINESS_DAYS,
  answerRateReport,
  noAnswerBoard,
} from '@/lib/no-answer-watch';
import { freshSentenceAr } from '@/lib/fresh-order';
import { DEFAULT_FLOW_WINDOW, FLOW_WINDOWS, flowWindowKey } from '@/lib/held-flow';

/**
 * GET /api/orders/confirmation/no-answer?startDate=&endDate=&part=board|report|flow|measure|weekly&window=6h|24h|7d&week=this|last
 *
 * «لا رد والطلبات المحجوزة» — read only. The board is «now»; the dates are the
 * answer-rate report's alone (default: the last fourteen days, today included,
 * clamped to ninety like every other window here).
 *
 * `?part=flow` is «حركة الطلبات» (`held-flow.ts`): what entered the agents' hands
 * and what left them over `window` (default 24h), how long the held orders have
 * sat, and how smoothly they move. It answers `{ flow }` and nothing else — the
 * board and the report are not read for it, and it ignores the dates.
 *
 * `?part=measure` is the measurement report of step G1 (`no-answer-measure.ts`): per agent per day, the «اتصل» presses, the «لا يرد» lines and what share of them came
 * under 30 seconds / 1 minute / 2 minutes after her press — with its «قاعدة الاحتساب». It answers `{ measure, window }` and nothing else, over the same dates as the report.
 *
 * The key is the team table's, `team.monitor`, and the refusal is the team
 * table's own words — the same people see both, and nobody else is asked
 * anything before the refusal. Agents and counts only: no customer field.
 */
export async function GET(req: Request) {
  try {
    const ctx = await requireContext();
    const { user, companyId, storeId, country } = ctx;

    if (!can(user, 'team.monitor')) {
      return NextResponse.json({ error: 'أداء الفريق للمشرف وحده.', errorAr: 'أداء الفريق للمشرف وحده.' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const now = new Date();
    const asked = { startDate: searchParams.get('startDate') || undefined, endDate: searchParams.get('endDate') || undefined };
    // «اليوم» is the store's when «يوم التقارير بتوقيت المتجر» is on (F-33): the asked days and the default window are cut at the
    // store's midnight, the same day the rows are filed under. Off — the default — null, the server's midnight as before.
    const timeZone = await reportDayZoneOf(ctx);
    let { start, end } = asked.startDate && asked.endDate ? getDateRange(asked, timeZone) : {};
    if (!start || !end || isNaN(start.getTime()) || isNaN(end.getTime())) {
      const zoned = timeZone ? lastStoreDays(now, REPORT_DEFAULT_DAYS, timeZone) : null;
      if (zoned) {
        ({ start, end } = zoned);
      } else {
        const from = new Date(now);
        from.setDate(from.getDate() - (REPORT_DEFAULT_DAYS - 1));
        start = startOfLocalDay(localDayKey(from))!;
        end = endOfLocalDay(localDayKey(now))!;
      }
    }

    const calendar = {
      workHoursStart: country.workHoursStart,
      workHoursEnd: country.workHoursEnd,
      weekendDays: country.weekendDays,
      timezone: country.timezone,
    };

    // `?part=flow`: «حركة الطلبات», its own question and its own window — after the key, so a person without it is refused
    // before anything is read, and before the window is even looked at.
    if (searchParams.get('part') === 'flow') {
      const asked = searchParams.get('window');
      const windowKey = asked === null ? DEFAULT_FLOW_WINDOW : flowWindowKey(asked);
      if (!windowKey) {
        const said = `المدة اللي طلبتها مش معروفة — اختر ${Object.values(FLOW_WINDOWS).map((w) => w.label).join(' أو ')}.`;
        return NextResponse.json({ error: said, errorAr: said, code: 'UNKNOWN_WINDOW' }, { status: 400 });
      }
      // Loaded only here: the board and the report never pay for the ledger's imports, and a test of them never loads the database.
      const { heldFlow } = await import('@/lib/held-flow-read');
      return NextResponse.json({ flow: await heldFlow({ companyId, storeId, calendar, windowKey, now }) });
    }

    // `?part=weekly` (request C3): «القياس كل أسبوع» — six figures against six targets and two checks, over the last seven complete local days
    // (`week=last`: the seven before). After the key, loaded only here like the flow; it ignores the dates. It runs in the report lane.
    if (searchParams.get('part') === 'weekly') {
      const [{ weeklyMeasures }, { weekKeyOf, weeklyWindowWords }] = await Promise.all([import('@/lib/weekly-measures-read'), import('@/lib/weekly-measures')]);
      const { weekly, window } = await weeklyMeasures({ companyId, storeId, calendar, week: weekKeyOf(searchParams.get('week')), now });
      return NextResponse.json({
        weekly,
        window: { week: window.week, start: window.start.toISOString(), end: window.end.toISOString(), fromDay: window.fromDay, toDay: window.toDay, timezone: window.timezone, words: weeklyWindowWords(window) },
      });
    }

    // `?part=measure`: the measurement report of step G1, its own question over the report's dates — after the key, loaded only here like the flow.
    if (searchParams.get('part') === 'measure') {
      const [{ readMeasure }, { db }] = await Promise.all([import('@/lib/no-answer-measure'), import('@/lib/db')]);
      return NextResponse.json({
        measure: await readMeasure(db, { companyId, storeId, start, end, timezone: country.timezone }),
        window: { start: start.toISOString(), end: end.toISOString(), timezone: country.timezone },
      });
    }

    // `?part=board` / `?part=report`: the screen asks for the board once and for the report on every date change, so
    // moving the dates never recomputes the board. Without `part`, both.
    const part = searchParams.get('part');
    const [board, report] = await Promise.all([
      part === 'report' ? undefined : noAnswerBoard({ companyId, storeId, calendar, now }),
      // `calendar` (request C3): the plan's numbering of the attempts needs the country's rest days and hours.
      part === 'board' ? undefined : answerRateReport({ companyId, storeId, timezone: country.timezone, start, end, calendar }),
    ]);

    return NextResponse.json({
      ...(board ? { board } : {}),
      ...(report ? { report } : {}),
      window: { start: start.toISOString(), end: end.toISOString(), timezone: country.timezone },
      rules: { stuckBusinessDays: STUCK_BUSINESS_DAYS, ...(board ? { freshMinutes: board.freshMinutes, freshSentenceAr: freshSentenceAr(board.freshMinutes) } : {}) },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
