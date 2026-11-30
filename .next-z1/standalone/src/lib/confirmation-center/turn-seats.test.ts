import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../db', () => ({ db: {} }));

import { CONFIRMATION_RULE_KINDS, validateConfirmationRuleRow, type ConfirmationRuleRow } from '../confirmation-rules';
import { activeRowsFresh } from '../confirmation-own-rules';
import { readConfirmationRules } from '../employee-numbers';
import { findConflicts, type CenterAgent } from './conflicts';
import { CENTER_SETTINGS_TODAY } from './settings-model';
import { TURN_SEAT_KIND, readSeats, seatAgents, validateSeats, type TurnSeat } from './turn-seats';

/** THE SEATS — a rule is bound to a turn, never to a person; and the live four-kind engine never meets a seat row. */

const agent = (id: string): CenterAgent => ({ id, name: id, workFrom: 540, workTo: 1380, takesWinback: true, noAnswerHour: null, winbackHour: null });
const seat = (turn: number, userId: string | null, over: Partial<TurnSeat> = {}): TurnSeat => ({ turn, userId, takesWinback: true, noAnswerHour: null, winbackHour: null, ...over });

describe('the shape of an arrangement', () => {
  it('is read back in turn order', () => {
    expect(validateSeats([seat(2, 'b'), seat(1, 'a'), seat(3, null)])).toEqual({ ok: true, seats: [seat(1, 'a'), seat(2, 'b'), seat(3, null)] });
  });

  it.each([
    ['a turn twice', [seat(1, 'a'), seat(1, 'b')]],
    ['one person in two seats', [seat(1, 'a'), seat(2, 'a')]],
    ['turn zero', [seat(0, 'a')]],
    ['a bad hour', [seat(1, 'a', { noAnswerHour: '25:00' })]],
    ['a missing field', [{ turn: 1, userId: 'a', takesWinback: true, noAnswerHour: null }]],
    ['a field nobody knows', [{ ...seat(1, 'a'), hand: 3 }]],
    ['not a list', { turn: 1 }],
  ])('%s is refused', (_name, input) => {
    expect(validateSeats(input)).toMatchObject({ ok: false });
  });
});

describe('the desk as it sits', () => {
  const desk = [agent('a'), agent('b'), agent('c')];

  it('with no seat is today: the same order, everybody takes winback, nobody has a special hour', () => {
    expect(seatAgents(desk, [])).toEqual(desk);
  });

  it('the seated come first in their seats’ order, with their seats’ rules; whoever has no seat follows', () => {
    const sat = seatAgents(desk, [seat(2, 'a'), seat(1, 'c', { takesWinback: false, noAnswerHour: '18:00' })]);
    expect(sat.map((a) => [a.id, a.takesWinback, a.noAnswerHour])).toEqual([['c', false, 1080], ['a', true, null], ['b', true, null]]);
  });

  it('REPLACING SOMEBODY RE-ENTERS NO RULE: the seat’s rules are the next sitter’s', () => {
    const rules = { takesWinback: false, noAnswerHour: '18:00', winbackHour: '12:00' };
    const before = seatAgents(desk, [seat(1, 'a', rules)])[0];
    const after = seatAgents([agent('b'), agent('new')], [seat(1, 'new', rules)])[0];
    expect({ ...after, id: 'a', name: 'a' }).toEqual(before);
  });

  it('an empty seat, and one whose person left the desk, act on nobody', () => {
    expect(seatAgents(desk, [seat(1, null, { takesWinback: false }), seat(2, 'gone', { noAnswerHour: '18:00' })])).toEqual(desk);
  });

  it('a seat’s own rules are judged as that person’s: «خاصة: …»', () => {
    const settings = { ...CENTER_SETTINGS_TODAY, forced: { noAnswer: { start: '18:00', slotMinutes: 60, agentsAtOnce: 1, newInterrupts: false }, winback: null } };
    const sat = seatAgents(desk, [seat(1, 'a', { noAnswerHour: '08:00' })]);
    expect(findConflicts(settings, { agents: sat, offers: [] })).toMatchObject([{ code: 'SLOT_OUTSIDE_WORK_HOURS', scopeAr: 'خاصة: a' }]);
  });
});

describe('reading the stored seats', () => {
  it('asks for this store’s active seat rows only, and skips a row it cannot read', async () => {
    const findMany = vi.fn(async () => [{ payload: seat(2, 'b') }, { payload: { turn: 'x' } }, { payload: seat(1, 'a') }]);
    expect(await readSeats({ confirmationRule: { findMany } } as never, 'c1', 's1')).toEqual([seat(1, 'a'), seat(2, 'b')]);
    expect(findMany.mock.calls[0][0 as never]).toMatchObject({ where: { companyId: 'c1', storeId: 's1', kind: TURN_SEAT_KIND, isActive: true } });
  });
});

describe('the live rules engine never meets a seat', () => {
  it('the seat is not one of its kinds, and a seat row it was handed anyway would be refused, never half-applied', () => {
    expect(CONFIRMATION_RULE_KINDS as readonly string[]).not.toContain(TURN_SEAT_KIND);
    const row = { kind: TURN_SEAT_KIND, name: 'الدور رقم 1', payload: seat(1, 'a') } as unknown as ConfirmationRuleRow;
    expect(validateConfirmationRuleRow(row)).toMatchObject({ ok: false, code: 'RULE_KIND' });
  });

  it('the pull’s loader and the save’s overlap check ask for the engine’s own kinds', async () => {
    const findMany = vi.fn(async () => []);
    const client = { confirmationRule: { findMany } } as never;
    await readConfirmationRules(client, `c-${Math.random()}`);
    await activeRowsFresh(client, 'c1');
    for (const [query] of findMany.mock.calls as unknown as [{ where: { kind: unknown } }][]) {
      expect(query.where.kind).toEqual({ in: [...CONFIRMATION_RULE_KINDS] });
    }
    expect(findMany).toHaveBeenCalledTimes(2);
  });

  it('every read of the table outside the seats’ own file names the kinds it wants', () => {
    const root = join(process.cwd(), 'src');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) files.push(path);
      }
    };
    walk(root);
    const unfiltered: string[] = [];
    for (const file of files) {
      const path = relative(root, file).split(sep).join('/');
      if (path === 'lib/confirmation-center/turn-seats.ts') continue;
      const text = readFileSync(file, 'utf8');
      for (const match of text.matchAll(/confirmationRule\.(findMany|findFirst)\(/g)) {
        if (!/kind: \{ in: \[\.\.\.CONFIRMATION_RULE_KINDS\] \}/.test(text.slice(match.index, match.index + 400))) unfiltered.push(`${path}:${match[1]}`);
      }
    }
    expect(unfiltered).toEqual([]);
  }, 60_000);
});
