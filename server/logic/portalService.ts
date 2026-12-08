// Applicant self-service portal: accounts, sign-in, the applicant's own profile, public vacancies.
// Applicant accounts are separate from staff accounts (tblUsers): their sessions live in their own map,
// so a portal token can never reach the staff API and a staff token never reaches the portal.

import crypto from 'node:crypto';
import type { Database } from '../db/Database';
import { levelOfRank, type Applicant, type PortalAccount, type PortalAccountSummary, type ProfileSummary, type PublicVacancy, type RequirementCheck, type Vacancy } from '../../shared/types';
import { hashPassword, verifyPassword } from './authentication';
import type { ApplicantService } from './applicantService';
import type { VacancyService } from './vacancyService';
import { AppError, ValidationError } from './errors';
import { screen, totalYears } from './scoringEngine';
import { normaliseNationalId, validateEmail, validatePassword } from './validation';

// The portal is public, so a lock-out is temporary (an attacker cannot lock someone out for good)
// and HR can lift it early.
const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const SESSION_HOURS = 8;

interface AccountRow {
  AccountID: number; Email: string; PasswordHash: string; Salt: string; ApplicantID: number | null;
  CreatedAt: string; LastLoginAt: string | null; IsActive: number; FailedAttempts: number;
  LockedUntil: string | null; MustChangePassword: number;
}

const isLocked = (r: AccountRow) => !!r.LockedUntil && r.LockedUntil > new Date().toISOString();
const today = () => new Date().toISOString().slice(0, 10);

const toPublic = (v: Vacancy): PublicVacancy => ({
  vacancyId: v.vacancyId!, jobTitle: v.jobTitle, department: v.department, minQualification: levelOfRank(v.minQualRank),
  minYears: v.minYears, mandatorySkills: v.mandatorySkills, desirableSkills: v.desirableSkills, status: v.status,
});

export class PortalService {
  private sessions = new Map<string, { accountId: number; expires: number }>();

  constructor(private db: Database, private applicants: ApplicantService, private vacancies: VacancyService) {}

  // ── Accounts and sessions ─────────────────────────────────────────

  register(rawEmail: string, password: string): { token: string; account: PortalAccount } {
    const email = validateEmail(rawEmail);
    validatePassword(password);
    if (this.findByEmail(email)) throw new ValidationError({ email: 'An account with this email already exists. Sign in instead.' });
    const { hash, salt } = hashPassword(password);
    const now = new Date().toISOString();
    const { lastId } = this.db.run('INSERT INTO tblApplicantAccounts (Email, PasswordHash, Salt, CreatedAt, LastLoginAt) VALUES (?, ?, ?, ?, ?)',
      [email, hash, salt, now, now]);
    return this.startSession(lastId);
  }

  login(rawEmail: string, password: string): { token: string; account: PortalAccount } {
    const row = this.findByEmail((rawEmail ?? '').trim());
    if (!row) {
      hashPassword(password ?? ''); // same work as a real check, so timing does not reveal which emails exist
      throw new AppError('Incorrect email or password.', 401);
    }
    if (!row.IsActive) throw new AppError('This account has been disabled. Contact Simbisa Brands HR.', 403);
    if (isLocked(row)) throw new AppError(`Too many failed attempts. Try again in ${LOCK_MINUTES} minutes, or contact Simbisa Brands HR.`, 403);

    if (!verifyPassword(password ?? '', row.PasswordHash, row.Salt)) {
      const attempts = row.FailedAttempts + 1;
      if (attempts >= MAX_ATTEMPTS) {
        const until = new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString();
        this.db.run('UPDATE tblApplicantAccounts SET FailedAttempts = 0, LockedUntil = ? WHERE AccountID = ?', [until, row.AccountID]);
        throw new AppError(`Too many failed attempts. Try again in ${LOCK_MINUTES} minutes, or contact Simbisa Brands HR.`, 403);
      }
      this.db.run('UPDATE tblApplicantAccounts SET FailedAttempts = ? WHERE AccountID = ?', [attempts, row.AccountID]);
      throw new AppError('Incorrect email or password.', 401);
    }
    this.db.run('UPDATE tblApplicantAccounts SET FailedAttempts = 0, LockedUntil = NULL, LastLoginAt = ? WHERE AccountID = ?',
      [new Date().toISOString(), row.AccountID]);
    return this.startSession(row.AccountID);
  }

  logout(token: string): void {
    this.sessions.delete(token);
  }

  /** Re-reads the account each request, so HR disabling or deleting it takes effect immediately. */
  resolve(token: string | undefined): PortalAccount | undefined {
    if (!token) return undefined;
    const s = this.sessions.get(token);
    if (!s || s.expires < Date.now()) { this.sessions.delete(token); return undefined; }
    const row = this.getRow(s.accountId);
    if (!row || !row.IsActive) { this.endSessionsOf(s.accountId); return undefined; }
    return this.toAccount(row);
  }

  changePassword(accountId: number, current: string, next: string): PortalAccount {
    const row = this.requireRow(accountId);
    if (!verifyPassword(current ?? '', row.PasswordHash, row.Salt)) throw new AppError('The current password is incorrect.', 400, { currentPassword: 'The current password is incorrect.' });
    validatePassword(next);
    if (next === current) throw new AppError('Choose a password different from the current one.', 400, { password: 'Choose a different password.' });
    const { hash, salt } = hashPassword(next);
    this.db.run('UPDATE tblApplicantAccounts SET PasswordHash = ?, Salt = ?, MustChangePassword = 0 WHERE AccountID = ?', [hash, salt, accountId]);
    return this.toAccount(this.requireRow(accountId));
  }

  /** Changes the sign-in email; the profile's contact email follows it. */
  changeEmail(accountId: number, password: string, rawEmail: string): PortalAccount {
    const row = this.requireRow(accountId);
    if (!verifyPassword(password ?? '', row.PasswordHash, row.Salt)) throw new AppError('The password is incorrect.', 400, { password: 'The password is incorrect.' });
    const email = validateEmail(rawEmail);
    const other = this.findByEmail(email);
    if (other && other.AccountID !== accountId) throw new ValidationError({ email: 'Another account already uses this email.' });
    this.db.transaction(() => {
      this.db.run('UPDATE tblApplicantAccounts SET Email = ? WHERE AccountID = ?', [email, accountId]);
      if (row.ApplicantID) this.db.run('UPDATE tblApplicants SET Email = ? WHERE ApplicantID = ?', [email, row.ApplicantID]);
    });
    return this.toAccount(this.requireRow(accountId));
  }

  /** The applicant deletes their account, profile and applications. Requires their password. */
  deleteOwnAccount(accountId: number, password: string): void {
    const row = this.requireRow(accountId);
    if (!verifyPassword(password ?? '', row.PasswordHash, row.Salt)) throw new AppError('The password is incorrect.', 400, { password: 'The password is incorrect.' });
    this.deleteAccountAndProfile(row);
  }

  // ── The applicant's own profile ───────────────────────────────────

  getProfile(accountId: number): Applicant | null {
    const row = this.requireRow(accountId);
    return row.ApplicantID ? this.applicants.get(row.ApplicantID) : null;
  }

  /** Creates or updates the applicant's own record. Fields HR controls (date applied, the vacancy HR
   *  captured them against) are kept as they are; the contact email is always the sign-in email. */
  saveProfile(accountId: number, input: Applicant): Applicant {
    const row = this.requireRow(accountId);
    const existing = row.ApplicantID ? this.applicants.get(row.ApplicantID) : undefined;
    const nationalId = normaliseNationalId(input?.nationalId ?? '');
    if (nationalId) {
      // Checked here, not left to ApplicantService, so the public never sees whose record it is.
      const taken = this.db.get('SELECT 1 FROM tblApplicants WHERE NationalID = ? AND ApplicantID IS NOT ?', [nationalId, row.ApplicantID]);
      if (taken) {
        throw new ValidationError({ nationalId: 'This National ID is already on our records. If it is yours, contact Simbisa Brands HR to link that record to your account.' });
      }
    }
    const profile: Applicant = {
      ...input,
      qualifications: input?.qualifications ?? [],
      experience: input?.experience ?? [],
      skills: input?.skills ?? [],
      email: row.Email,
      dateApplied: existing?.dateApplied ?? today(),
      vacancyId: existing?.vacancyId ?? null,
    };
    const saved = this.applicants.save(profile, row.ApplicantID ?? undefined);
    if (!row.ApplicantID) this.db.run('UPDATE tblApplicantAccounts SET ApplicantID = ? WHERE AccountID = ?', [saved.applicantId!, accountId]);
    return saved;
  }

  requireApplicantId(accountId: number): number {
    const row = this.requireRow(accountId);
    if (!row.ApplicantID) throw new AppError('Complete your profile before applying.', 409);
    return row.ApplicantID;
  }

  // ── Vacancies as the public sees them ─────────────────────────────

  openVacancies(): PublicVacancy[] {
    return this.vacancies.list('Open').map(toPublic);
  }

  vacancy(id: number): PublicVacancy {
    const v = this.vacancies.get(id);
    if (v.status !== 'Open') throw new AppError('This vacancy is closed.', 404);
    return toPublic(v);
  }

  /** Runs the scoring engine's filter stage for one applicant, so they can see what they are missing.
   *  Scores and ranks are never shown to applicants. */
  checkRequirements(accountId: number, vacancyId: number): RequirementCheck {
    const row = this.requireRow(accountId);
    if (!row.ApplicantID) return { meets: false, reasons: ['Complete your profile first'] };
    const profile = this.applicants.loadProfile(row.ApplicantID);
    const vacancy = this.vacancies.get(vacancyId);
    const c = screen(vacancy, profile ? [profile] : []).candidates[0];
    if (!c || !profile) return { meets: false, reasons: [] };
    const held = new Set(profile.skills.map((s) => s.trim().toLowerCase()));
    const has = (skill: string) => ({ skill, held: held.has(skill.trim().toLowerCase()) });
    return {
      meets: c.eligible,
      reasons: c.rejectionReasons,
      detail: {
        qualification: { yours: c.highestQualRank, required: vacancy.minQualRank },
        experience: { yours: c.yearsExperience, required: vacancy.minYears },
        mandatory: vacancy.mandatorySkills.map(has),
        desirable: vacancy.desirableSkills.map(has),
      },
    };
  }

  /** Totals from the applicant's own profile, counted by the same rules screening uses. */
  profileSummary(accountId: number): ProfileSummary | null {
    const row = this.requireRow(accountId);
    if (!row.ApplicantID) return null;
    const a = this.applicants.get(row.ApplicantID);
    const asOf = today();
    return {
      totalYears: totalYears(a.experience, asOf),
      highestRank: Math.max(0, ...a.qualifications.map((q) => q.levelRank ?? 0)),
      skills: a.skills.length,
      jobs: a.experience.map((x) => ({ jobTitle: x.jobTitle, employer: x.employer, years: totalYears([x], asOf), current: !x.endDate })),
    };
  }

  // ── HR administration ─────────────────────────────────────────────

  listAccounts(): PortalAccountSummary[] {
    const rows = this.db.all<AccountRow & { FirstName: string | null; Surname: string | null; NationalID: string | null; Applications: number }>(`
      SELECT p.*, a.FirstName, a.Surname, a.NationalID,
             (SELECT COUNT(*) FROM tblApplications x WHERE x.ApplicantID = p.ApplicantID AND x.Status <> 'Withdrawn') AS Applications
      FROM tblApplicantAccounts p LEFT JOIN tblApplicants a ON a.ApplicantID = p.ApplicantID
      ORDER BY p.CreatedAt DESC`);
    return rows.map((r) => ({
      accountId: r.AccountID, email: r.Email, applicantId: r.ApplicantID,
      applicantName: r.FirstName ? `${r.FirstName} ${r.Surname}` : null, nationalId: r.NationalID,
      createdAt: r.CreatedAt, lastLoginAt: r.LastLoginAt, isActive: !!r.IsActive, isLocked: isLocked(r),
      mustChangePassword: !!r.MustChangePassword, applications: r.Applications,
    }));
  }

  accountForApplicant(applicantId: number): PortalAccountSummary | null {
    return this.listAccounts().find((a) => a.applicantId === applicantId) ?? null;
  }

  setActive(accountId: number, active: boolean): void {
    this.requireRow(accountId);
    this.db.run('UPDATE tblApplicantAccounts SET IsActive = ? WHERE AccountID = ?', [active ? 1 : 0, accountId]);
    if (!active) this.endSessionsOf(accountId);
  }

  unlock(accountId: number): void {
    this.requireRow(accountId);
    this.db.run('UPDATE tblApplicantAccounts SET FailedAttempts = 0, LockedUntil = NULL WHERE AccountID = ?', [accountId]);
  }

  /** For an applicant who forgot their password: HR gives them a temporary one, changed at next sign-in. */
  resetPassword(accountId: number, password: string): void {
    this.requireRow(accountId);
    validatePassword(password);
    const { hash, salt } = hashPassword(password);
    this.db.run(`UPDATE tblApplicantAccounts SET PasswordHash = ?, Salt = ?, FailedAttempts = 0, LockedUntil = NULL, MustChangePassword = 1
                 WHERE AccountID = ?`, [hash, salt, accountId]);
    this.endSessionsOf(accountId);
  }

  /** Attaches an account to an applicant HR captured earlier (e.g. from a paper CV), once HR has
   *  confirmed it is the same person. */
  linkToApplicant(accountId: number, applicantId: number): void {
    const row = this.requireRow(accountId);
    if (row.ApplicantID) throw new AppError('This account already has a profile. Delete or unlink that first.');
    this.applicants.get(applicantId);
    if (this.db.get('SELECT 1 FROM tblApplicantAccounts WHERE ApplicantID = ?', [applicantId])) {
      throw new AppError('That applicant already has a portal account.');
    }
    this.db.transaction(() => {
      this.db.run('UPDATE tblApplicantAccounts SET ApplicantID = ? WHERE AccountID = ?', [applicantId, accountId]);
      this.db.run('UPDATE tblApplicants SET Email = ? WHERE ApplicantID = ?', [row.Email, applicantId]);
    });
  }

  /** Detaches the login from the applicant record; the record stays for HR. */
  unlink(accountId: number): void {
    this.requireRow(accountId);
    this.db.run('UPDATE tblApplicantAccounts SET ApplicantID = NULL WHERE AccountID = ?', [accountId]);
  }

  /** HR removes the login only; the applicant record and applications stay. */
  deleteLogin(accountId: number): void {
    this.requireRow(accountId);
    this.endSessionsOf(accountId);
    this.db.run('DELETE FROM tblApplicantAccounts WHERE AccountID = ?', [accountId]);
  }

  /** Drops every portal session (after a restore, when account rows may have changed). */
  clearSessions(): void {
    this.sessions.clear();
  }

  // ── internals ─────────────────────────────────────────────────────

  private startSession(accountId: number) {
    const token = crypto.randomBytes(32).toString('hex');
    this.sessions.set(token, { accountId, expires: Date.now() + SESSION_HOURS * 3600_000 });
    return { token, account: this.toAccount(this.requireRow(accountId)) };
  }

  private endSessionsOf(accountId: number) {
    for (const [t, s] of this.sessions) if (s.accountId === accountId) this.sessions.delete(t);
  }

  private deleteAccountAndProfile(row: AccountRow) {
    this.endSessionsOf(row.AccountID);
    // Deleting the applicant cascades to the account, qualifications, experience, skills and applications.
    this.db.transaction(() => {
      if (row.ApplicantID) this.db.run('DELETE FROM tblApplicants WHERE ApplicantID = ?', [row.ApplicantID]);
      this.db.run('DELETE FROM tblApplicantAccounts WHERE AccountID = ?', [row.AccountID]);
    });
  }

  private findByEmail(email: string) {
    return this.db.get<AccountRow>('SELECT * FROM tblApplicantAccounts WHERE Email = ?', [email]);
  }

  private getRow(accountId: number) {
    return this.db.get<AccountRow>('SELECT * FROM tblApplicantAccounts WHERE AccountID = ?', [accountId]);
  }

  private requireRow(accountId: number): AccountRow {
    const row = this.getRow(accountId);
    if (!row) throw new AppError('That portal account no longer exists.', 404);
    return row;
  }

  private toAccount(r: AccountRow): PortalAccount {
    const name = r.ApplicantID
      ? this.db.get<{ FirstName: string; Surname: string }>('SELECT FirstName, Surname FROM tblApplicants WHERE ApplicantID = ?', [r.ApplicantID])
      : undefined;
    return {
      accountId: r.AccountID, email: r.Email, hasProfile: !!r.ApplicantID,
      displayName: name ? `${name.FirstName} ${name.Surname}` : null, mustChangePassword: !!r.MustChangePassword,
    };
  }
}
