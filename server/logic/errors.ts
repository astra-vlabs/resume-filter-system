import fs from 'node:fs';
import path from 'node:path';
import type { FieldErrors } from '../../shared/types';

/** An error whose message is safe to show the user as-is. */
export class AppError extends Error {
  constructor(message: string, public readonly status = 400, public readonly fieldErrors?: FieldErrors) {
    super(message);
  }
}

export class ValidationError extends AppError {
  constructor(fieldErrors: FieldErrors) {
    super('Please correct the highlighted fields.', 400, fieldErrors);
  }
}

// Resolved on each use so a host (Electron, tests) can set RFS_LOG_DIR after this module loads.
const logDir = () => path.resolve(process.env.RFS_LOG_DIR ?? 'logs');
const errorLogFile = () => path.join(logDir(), 'error.log');

/** Technical details go to the error log (date, time, user, routine); users see plain language (blueprint §12). */
export function logError(routine: string, username: string | undefined, err: unknown): void {
  try {
    fs.mkdirSync(logDir(), { recursive: true });
    const detail = err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err);
    const line = JSON.stringify({ at: new Date().toISOString(), user: username ?? '-', routine, detail });
    fs.appendFileSync(errorLogFile(), line + '\n');
  } catch {
    // Logging must never take the program down.
  }
}

export interface LogEntry { at: string; user: string; routine: string; detail: string }

export function readErrorLog(limit = 200): LogEntry[] {
  const file = errorLogFile();
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean)
    .slice(-limit).reverse()
    .map((line) => { try { return JSON.parse(line) as LogEntry; } catch { return { at: '', user: '', routine: '', detail: line }; } });
}
