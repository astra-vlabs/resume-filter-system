// Manual and scheduled backups with retention; restore copies the current file aside first (blueprint §13).

import fs from 'node:fs';
import path from 'node:path';
import type { Database } from '../db/Database';
import { AppError } from './errors';

const DAILY_KEEP = 14;
const WEEKLY_KEEP = 8;
export type BackupKind = 'manual' | 'daily' | 'weekly' | 'pre-restore';

export interface BackupFile { name: string; kind: BackupKind; sizeBytes: number; createdAt: string }

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

export class BackupService {
  constructor(private db: Database, private dir: string) {}

  create(kind: BackupKind): BackupFile {
    const name = `ResumeFilterDB_${kind}_${stamp()}.sqlite`;
    this.db.backupTo(path.join(this.dir, name));
    this.prune();
    return this.list().find((b) => b.name === name)!;
  }

  list(): BackupFile[] {
    if (!fs.existsSync(this.dir)) return [];
    return fs.readdirSync(this.dir)
      .map((name) => ({ name, m: /^ResumeFilterDB_(manual|daily|weekly|pre-restore)_/.exec(name) }))
      .filter((f) => f.m)
      .map(({ name, m }) => {
        const st = fs.statSync(path.join(this.dir, name));
        return { name, kind: m![1] as BackupKind, sizeBytes: st.size, createdAt: st.mtime.toISOString() };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  restore(name: string): BackupFile {
    // Only names from our own listing are accepted, so a request cannot point outside the backup folder.
    const file = this.list().find((b) => b.name === name);
    if (!file) throw new AppError('That backup file was not found.', 404);
    const aside = path.join(this.dir, `ResumeFilterDB_pre-restore_${stamp()}.sqlite`);
    try {
      this.db.restoreFrom(path.join(this.dir, file.name), aside);
    } catch (err) {
      throw new AppError('The selected file could not be restored. It may be damaged or not a Resume Filter backup. The current database was left unchanged.', 400);
    }
    return file;
  }

  /** Keeps the last 14 daily and 8 weekly copies; manual and pre-restore copies are kept until removed by hand. */
  private prune(): void {
    const all = this.list();
    const drop = [
      ...all.filter((b) => b.kind === 'daily').slice(DAILY_KEEP),
      ...all.filter((b) => b.kind === 'weekly').slice(WEEKLY_KEEP),
    ];
    for (const b of drop) fs.rmSync(path.join(this.dir, b.name), { force: true });
  }

  /** Takes a daily copy if none exists for today, and a weekly copy on Sundays. Checked hourly. */
  startSchedule(onError: (err: unknown) => void): NodeJS.Timeout {
    const tick = () => {
      try {
        const today = new Date().toISOString().slice(0, 10);
        const has = (kind: BackupKind) => this.list().some((b) => b.kind === kind && b.createdAt.slice(0, 10) === today);
        if (!has('daily')) this.create('daily');
        if (new Date().getDay() === 0 && !has('weekly')) this.create('weekly');
      } catch (err) {
        onError(err);
      }
    };
    tick();
    return setInterval(tick, 3600_000);
  }
}
