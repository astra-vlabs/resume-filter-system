// Credentials checked against salted hashes; lock-out after three failures; roles (blueprint §6.1).

import crypto from 'node:crypto';
import type { Database } from '../db/Database';
import type { Role, SessionUser } from '../../shared/types';
import { AppError } from './errors';
import { validatePassword } from './validation';

const MAX_ATTEMPTS = 3;
const SESSION_HOURS = 10;

export const DEFAULT_ADMIN = { username: 'admin', password: 'admin123' };

export function hashPassword(password: string, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  const candidate = Buffer.from(hashPassword(password, salt).hash, 'hex');
  const stored = Buffer.from(hash, 'hex');
  return candidate.length === stored.length && crypto.timingSafeEqual(candidate, stored);
}

interface UserRow {
  UserID: number; Username: string; FullName: string; PasswordHash: string; Salt: string;
  Role: Role; IsActive: number; IsLocked: number; FailedAttempts: number; MustChangePassword: number;
}

const toSession = (r: UserRow): SessionUser => ({
  userId: r.UserID, username: r.Username, fullName: r.FullName, role: r.Role, mustChangePassword: !!r.MustChangePassword,
});

export class Authentication {
  private sessions = new Map<string, { user: SessionUser; expires: number }>();

  constructor(private db: Database) {}

  /** Creates the default Administrator on an empty database; its password must be changed at first login. */
  ensureDefaultAdmin(): void {
    const count = this.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM tblUsers')!.n;
    if (count > 0) return;
    const { hash, salt } = hashPassword(DEFAULT_ADMIN.password);
    this.db.run(
      `INSERT INTO tblUsers (Username, FullName, PasswordHash, Salt, Role, MustChangePassword) VALUES (?, ?, ?, ?, 'Administrator', 1)`,
      [DEFAULT_ADMIN.username, 'HR Administrator', hash, salt],
    );
  }

  login(username: string, password: string): { token: string; user: SessionUser } {
    const row = this.db.get<UserRow>('SELECT * FROM tblUsers WHERE Username = ?', [(username ?? '').trim()]);
    if (!row) throw new AppError('Incorrect username or password.', 401);
    if (row.IsLocked) throw new AppError('This account is locked after three failed attempts. Ask the Administrator to reset it.', 403);
    if (!row.IsActive) throw new AppError('This account is inactive. Ask the Administrator to reactivate it.', 403);

    if (!verifyPassword(password ?? '', row.PasswordHash, row.Salt)) {
      const attempts = row.FailedAttempts + 1;
      const locked = attempts >= MAX_ATTEMPTS;
      this.db.run('UPDATE tblUsers SET FailedAttempts = ?, IsLocked = ? WHERE UserID = ?', [attempts, locked ? 1 : 0, row.UserID]);
      if (locked) throw new AppError('Three failed attempts: this account is now locked. Ask the Administrator to reset it.', 403);
      const left = MAX_ATTEMPTS - attempts;
      throw new AppError(`Incorrect username or password. ${left} attempt${left === 1 ? '' : 's'} left before the account locks.`, 401);
    }

    this.db.run('UPDATE tblUsers SET FailedAttempts = 0 WHERE UserID = ?', [row.UserID]);
    const token = crypto.randomBytes(32).toString('hex');
    const user = toSession(row);
    this.sessions.set(token, { user, expires: Date.now() + SESSION_HOURS * 3600_000 });
    return { token, user };
  }

  logout(token: string): void {
    this.sessions.delete(token);
  }

  /** Re-reads the user each request so deactivation, locking and role changes apply immediately. */
  resolve(token: string | undefined): SessionUser | undefined {
    if (!token) return undefined;
    const s = this.sessions.get(token);
    if (!s || s.expires < Date.now()) { this.sessions.delete(token); return undefined; }
    const row = this.db.get<UserRow>('SELECT * FROM tblUsers WHERE UserID = ?', [s.user.userId]);
    if (!row || !row.IsActive || row.IsLocked) { this.sessions.delete(token); return undefined; }
    s.user = toSession(row);
    return s.user;
  }

  changePassword(userId: number, current: string, next: string): void {
    const row = this.db.get<UserRow>('SELECT * FROM tblUsers WHERE UserID = ?', [userId]);
    if (!row || !verifyPassword(current ?? '', row.PasswordHash, row.Salt)) throw new AppError('The current password is incorrect.', 400, { currentPassword: 'The current password is incorrect.' });
    validatePassword(next);
    if (next === current) throw new AppError('Choose a password different from the current one.', 400, { password: 'Choose a different password.' });
    const { hash, salt } = hashPassword(next);
    this.db.run('UPDATE tblUsers SET PasswordHash = ?, Salt = ?, MustChangePassword = 0 WHERE UserID = ?', [hash, salt, userId]);
  }

  /** Drops every session (used after a restore, when user rows may have changed). */
  clearSessions(exceptToken?: string): void {
    for (const t of this.sessions.keys()) if (t !== exceptToken) this.sessions.delete(t);
  }
}
