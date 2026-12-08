// Applications made through the applicant portal (or added by HR on an applicant's behalf).
// Applying links the applicant to the vacancy, so "only linked applicants" screening includes them.

import type { Database } from '../db/Database';
import { APPLICATION_STATUSES, type Application, type ApplicationStatus, type VacancyStatus } from '../../shared/types';
import { AppError } from './errors';

interface ApplicationRow {
  ApplicationID: number; ApplicantID: number; FirstName: string; Surname: string; VacancyID: number;
  JobTitle: string; Department: string; VacancyStatus: VacancyStatus; AppliedAt: string; Status: ApplicationStatus;
}

const toApplication = (r: ApplicationRow): Application => ({
  applicationId: r.ApplicationID, applicantId: r.ApplicantID, applicantName: `${r.FirstName} ${r.Surname}`,
  vacancyId: r.VacancyID, jobTitle: r.JobTitle, department: r.Department, vacancyStatus: r.VacancyStatus,
  appliedAt: r.AppliedAt, status: r.Status,
});

const SELECT = `
  SELECT p.ApplicationID, p.ApplicantID, a.FirstName, a.Surname, p.VacancyID, v.JobTitle, v.Department,
         v.Status AS VacancyStatus, p.AppliedAt, p.Status
  FROM tblApplications p
  JOIN tblApplicants a ON a.ApplicantID = p.ApplicantID
  JOIN tblVacancies v ON v.VacancyID = p.VacancyID`;

export class ApplicationService {
  constructor(private db: Database) {}

  forApplicant(applicantId: number): Application[] {
    return this.db.all<ApplicationRow>(`${SELECT} WHERE p.ApplicantID = ? ORDER BY p.AppliedAt DESC, p.ApplicationID DESC`, [applicantId]).map(toApplication);
  }

  get(applicationId: number): Application {
    const row = this.db.get<ApplicationRow>(`${SELECT} WHERE p.ApplicationID = ?`, [applicationId]);
    if (!row) throw new AppError('That application no longer exists.', 404);
    return toApplication(row);
  }

  /** Applies to an open vacancy. Re-applying after withdrawing reopens the same application. */
  apply(applicantId: number, vacancyId: number): Application {
    const vacancy = this.db.get<{ Status: VacancyStatus }>('SELECT Status FROM tblVacancies WHERE VacancyID = ?', [vacancyId]);
    if (!vacancy) throw new AppError('That vacancy no longer exists.', 404);
    if (vacancy.Status !== 'Open') throw new AppError('This vacancy is closed and no longer accepts applications.');
    const existing = this.db.get<{ ApplicationID: number; Status: ApplicationStatus }>(
      'SELECT ApplicationID, Status FROM tblApplications WHERE ApplicantID = ? AND VacancyID = ?', [applicantId, vacancyId]);
    if (existing && existing.Status !== 'Withdrawn') throw new AppError('You have already applied for this vacancy.');
    const now = new Date().toISOString();
    if (existing) {
      this.db.run(`UPDATE tblApplications SET Status = 'Submitted', AppliedAt = ? WHERE ApplicationID = ?`, [now, existing.ApplicationID]);
      return this.get(existing.ApplicationID);
    }
    const { lastId } = this.db.run('INSERT INTO tblApplications (ApplicantID, VacancyID, AppliedAt) VALUES (?, ?, ?)', [applicantId, vacancyId, now]);
    return this.get(lastId);
  }

  /** HR sets the outcome; the applicant sees it in the portal. */
  setStatus(applicationId: number, status: ApplicationStatus): Application {
    if (!(APPLICATION_STATUSES as readonly string[]).includes(status)) throw new AppError(`Status must be one of: ${APPLICATION_STATUSES.join(', ')}.`);
    const r = this.db.run('UPDATE tblApplications SET Status = ? WHERE ApplicationID = ?', [status, applicationId]);
    if (!r.changes) throw new AppError('That application no longer exists.', 404);
    return this.get(applicationId);
  }

  /** The applicant withdraws their own application (only theirs: the applicant ID is part of the match). */
  withdraw(applicantId: number, applicationId: number): Application {
    const r = this.db.run(`UPDATE tblApplications SET Status = 'Withdrawn' WHERE ApplicationID = ? AND ApplicantID = ?`, [applicationId, applicantId]);
    if (!r.changes) throw new AppError('That application no longer exists.', 404);
    return this.get(applicationId);
  }

  delete(applicationId: number): void {
    const r = this.db.run('DELETE FROM tblApplications WHERE ApplicationID = ?', [applicationId]);
    if (!r.changes) throw new AppError('That application no longer exists.', 404);
  }
}
