// The single gateway to the database (blueprint §9.1). Nothing outside this class opens a connection,
// and every statement is parameterised. Moving to another engine (e.g. SQL Server Express) changes only this file.

import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { SCHEMA } from './schema';

export type Params = SQLInputValue[];

export class Database {
  private conn!: DatabaseSync;

  constructor(public readonly filePath: string) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    this.open();
  }

  private open(): void {
    this.conn = new DatabaseSync(this.filePath);
    // busy_timeout: the desktop app and a separate portal server may share this file, so a writer
    // waits for the other's lock instead of failing at once.
    this.conn.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = DELETE; PRAGMA busy_timeout = 5000;');
    this.conn.exec(SCHEMA);
  }

  all<T>(sql: string, params: Params = []): T[] {
    return this.conn.prepare(sql).all(...params) as T[];
  }

  get<T>(sql: string, params: Params = []): T | undefined {
    return this.conn.prepare(sql).get(...params) as T | undefined;
  }

  run(sql: string, params: Params = []): { changes: number; lastId: number } {
    const r = this.conn.prepare(sql).run(...params);
    return { changes: Number(r.changes), lastId: Number(r.lastInsertRowid) };
  }

  transaction<T>(fn: () => T): T {
    this.conn.exec('BEGIN');
    try {
      const result = fn();
      this.conn.exec('COMMIT');
      return result;
    } catch (err) {
      this.conn.exec('ROLLBACK');
      throw err;
    }
  }

  /** Writes a consistent copy of the live database to `target`. */
  backupTo(target: string): void {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    this.conn.prepare('VACUUM INTO ?').run(target);
  }

  /** Replaces the live database with `source`; the current file is copied to `asideCopy` first. */
  restoreFrom(source: string, asideCopy: string): void {
    // Check the source is a readable database with our tables before touching the live file.
    const probe = new DatabaseSync(source, { readOnly: true });
    try {
      probe.prepare('SELECT COUNT(*) FROM tblUsers').get();
    } finally {
      probe.close();
    }
    this.backupTo(asideCopy);
    this.conn.close();
    try {
      fs.copyFileSync(source, this.filePath);
    } finally {
      this.open();
    }
  }

  close(): void {
    this.conn.close();
  }
}
