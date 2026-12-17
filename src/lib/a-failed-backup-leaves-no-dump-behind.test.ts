import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * F-45 — A FAILED BACKUP LEAVES NO `.dump` BEHIND.
 *
 * `pg_dump` creates its file before it has anything to write: a refused connection leaves an empty file, the timeout's SIGKILL a
 * half-written one. Before F-45 one such failure a day was one stray file. Now a failed backup is tried again the same day, and every
 * stray file is a NEWER name than the good dumps: `prune` keeps the newest BACKUP_KEEP (14) by name, so the next good run deleted the
 * good dumps under the broken ones, and `backupHealth` called a broken file «the latest backup».
 *
 * `pg_dump` and `pg_restore` are replaced by a fake `spawn` that does to the file what the real ones do.
 */

type Behaviour = 'refused' | 'killed' | 'spawn-error' | 'ok';
const { plan } = vi.hoisted(() => ({ plan: { next: [] as string[] } }));

vi.mock('node:child_process', () => ({
  spawn: (cmd: string, args: string[]) => {
    const child = Object.assign(new EventEmitter(), {
      stdout: new EventEmitter(),
      stderr: new EventEmitter(),
      kill: () => true,
    });
    const file = args[args.indexOf('--file') + 1] ?? args[args.length - 1];
    setImmediate(() => {
      if (cmd === 'pg_restore') {
        child.stdout.emit('data', 'TOC: a table');
        child.emit('close', 0);
        return;
      }
      const how = (plan.next.shift() ?? 'ok') as Behaviour;
      if (how === 'refused') {
        writeFileSync(file, '');
        child.stderr.emit('data', 'connection refused');
        child.emit('close', 1);
      } else if (how === 'killed') {
        writeFileSync(file, Buffer.alloc(4096, 7));
        child.emit('close', null);
      } else if (how === 'spawn-error') {
        writeFileSync(file, '');
        child.emit('error', Object.assign(new Error('spawn pg_dump EAGAIN'), { code: 'EAGAIN' }));
      } else {
        writeFileSync(file, Buffer.alloc(8192, 1));
        child.emit('close', 0);
      }
    });
    return child;
  },
}));

import { backupHealth, backupName, takeBackup } from './backup';

let dir: string;
const DAY0 = new Date('2026-12-10T00:00:00.000Z').getTime();

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'zaki-backup-f45-'));
  process.env.DATABASE_URL = 'postgresql://dummy:dummy@localhost:5432/example';
  delete process.env.BACKUP_UPLOAD_CMD;
  plan.next = [];
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const dumps = async () => (await readdir(dir)).filter((n) => n.endsWith('.dump')).sort();

describe('a backup that fails', () => {
  it.each(['refused', 'killed', 'spawn-error'] as const)('leaves no .dump when pg_dump is %s', async (how) => {
    plan.next = [how];
    await expect(takeBackup({ dir, now: new Date(DAY0) })).rejects.toThrow();
    expect(await dumps(), 'نسخة فاشلة بقيت بالمجلد').toEqual([]);
  });

  it('twelve failed attempts in a day leave the fourteen good dumps of the last fortnight alone', async () => {
    // Fourteen good dumps, one a day, the newest yesterday.
    const good: string[] = [];
    for (let d = 14; d >= 1; d--) {
      const name = backupName(new Date(DAY0 - d * 86_400_000));
      await writeFile(join(dir, name), Buffer.alloc(8192, 1));
      good.push(name);
    }
    // Today: twelve failures (the same-day retries), then the one that works.
    plan.next = Array.from({ length: 12 }, (_, i) => (i % 2 ? 'killed' : 'refused'));
    for (let i = 0; i < 12; i++) {
      await expect(takeBackup({ dir, now: new Date(DAY0 + i * 60_000) })).rejects.toThrow();
    }
    const taken = await takeBackup({ dir, now: new Date(DAY0 + 4 * 3600_000) });
    expect(taken.pruned).toBe(1);

    const left = await dumps();
    // The oldest goes for today's — and only it: the other thirteen good ones are still there.
    expect(left.filter((n) => good.includes(n)), 'الحذف شال النسخ السليمة تحت الفاشلة').toEqual(good.slice(1));
    expect(left).toHaveLength(14);
    // And the newest is the good one taken today, not a broken file.
    const health = await backupHealth({ dir, now: new Date(DAY0 + 4 * 3600_000) });
    expect(health.latest?.file).toBe(backupName(new Date(DAY0 + 4 * 3600_000)));
    expect(health.problems.join(' ')).not.toContain('شبه فارغة');
  });
});
