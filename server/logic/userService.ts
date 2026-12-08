import type { Database } from '../db/Database';
import type { Role, User } from '../../shared/types';
import { hashPassword } from './authentication';
import { AppError, ValidationError } from './errors';
import { validatePassword, validateUser } from './validation';

interface UserRow {
  UserID: number; Username: string; FullName: string; Role: Role;
  IsActive: number; IsLocked: number; FailedAttempts: number; MustChangePassword: number;
}

const toUser = (r: UserRow): User => ({
  userId: r.UserID, username: r.Username, fullName: r.FullName, role: r.Role,
  isActive: !!r.IsActive, isLocked: !!r.IsLocked, failedAttempts: r.FailedAttempts, mustChangePassword: !!r.MustChangePassword,
});

export interface UserInput { username: string; fullName: string; role: Role; isActive: boolean; password?: string }

export class UserService {
  constructor(private db: Database) {}

  list(): User[] {
    return this.db.all<UserRow>('SELECT * FROM tblUsers ORDER BY Username').map(toUser);
  }

  private get(id: number): User {
    const r = this.db.get<UserRow>('SELECT * FROM tblUsers WHERE UserID = ?', [id]);
    if (!r) throw new AppError('That user no longer exists.', 404);
    return toUser(r);
  }

  /** New accounts get a temporary password that must be changed at first login. */
  create(u: UserInput): User {
    validateUser(u);
    validatePassword(u.password ?? '');
    if (this.db.get('SELECT 1 FROM tblUsers WHERE Username = ?', [u.username.trim()])) {
      throw new ValidationError({ username: `Username ${u.username.trim()} is already taken.` });
    }
    const { hash, salt } = hashPassword(u.password!);
    const { lastId } = this.db.run(
      `INSERT INTO tblUsers (Username, FullName, PasswordHash, Salt, Role, IsActive, MustChangePassword) VALUES (?, ?, ?, ?, ?, ?, 1)`,
      [u.username.trim(), u.fullName.trim(), hash, salt, u.role, u.isActive ? 1 : 0]);
    return this.get(lastId);
  }

  update(id: number, u: UserInput, actingUserId: number): User {
    validateUser(u);
    if (this.db.get('SELECT 1 FROM tblUsers WHERE Username = ? AND UserID <> ?', [u.username.trim(), id])) {
      throw new ValidationError({ username: `Username ${u.username.trim()} is already taken.` });
    }
    const current = this.get(id);
    const losingAdmin = current.role === 'Administrator' && current.isActive && (u.role !== 'Administrator' || !u.isActive);
    if (losingAdmin && this.activeAdminCount() <= 1) throw new AppError('At least one active Administrator must remain.');
    if (id === actingUserId && !u.isActive) throw new AppError('You cannot deactivate your own account.');
    this.db.run('UPDATE tblUsers SET Username = ?, FullName = ?, Role = ?, IsActive = ? WHERE UserID = ?',
      [u.username.trim(), u.fullName.trim(), u.role, u.isActive ? 1 : 0, id]);
    return this.get(id);
  }

  /** Unlocks the account and sets a temporary password that must be changed at next login. */
  resetPassword(id: number, password: string): User {
    validatePassword(password);
    this.get(id);
    const { hash, salt } = hashPassword(password);
    this.db.run('UPDATE tblUsers SET PasswordHash = ?, Salt = ?, IsLocked = 0, FailedAttempts = 0, MustChangePassword = 1 WHERE UserID = ?', [hash, salt, id]);
    return this.get(id);
  }

  private activeAdminCount(): number {
    return this.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM tblUsers WHERE Role = 'Administrator' AND IsActive = 1`)!.n;
  }
}
