import type { Database } from '../db/Database';
import { rankOfLevel, type Applicant, type ApplicantSummary } from '../../shared/types';
import { AppError, ValidationError } from './errors';
import { validateApplicant } from './validation';
import type { ApplicantProfile } from './scoringEngine';

interface ApplicantRow {
  ApplicantID: number; FirstName: string; Surname: string; NationalID: string; Gender: string;
  Phone: string; Email: string; DateApplied: string; VacancyID: number | null; VacancyTitle: string | null; HasAccount: number;
}

const toSummary = (r: ApplicantRow): ApplicantSummary => ({
  applicantId: r.ApplicantID, firstName: r.FirstName, surname: r.Surname, nationalId: r.NationalID, gender: r.Gender,
  phone: r.Phone, email: r.Email, dateApplied: r.DateApplied, vacancyId: r.VacancyID, vacancyTitle: r.VacancyTitle,
  hasPortalAccount: !!r.HasAccount,
});

const SUMMARY_SELECT = `
  SELECT a.*, v.JobTitle AS VacancyTitle,
         EXISTS (SELECT 1 FROM tblApplicantAccounts p WHERE p.ApplicantID = a.ApplicantID) AS HasAccount
  FROM tblApplicants a LEFT JOIN tblVacancies v ON v.VacancyID = a.VacancyID`;

/** Applicants "linked" to a vacancy: captured against it by HR, or applied for it through the portal. */
const LINKED_TO_VACANCY = `(VacancyID = ? OR ApplicantID IN
  (SELECT ApplicantID FROM tblApplications WHERE VacancyID = ? AND Status <> 'Withdrawn'))`;

export interface ApplicantFilter { search?: string; vacancyId?: number; from?: string; to?: string }

export class ApplicantService {
  constructor(private db: Database) {}

  list(f: ApplicantFilter = {}): ApplicantSummary[] {
    const where: string[] = [];
    const params: (string | number)[] = [];
    if (f.search?.trim()) {
      const like = `%${f.search.trim()}%`;
      where.push(`(a.FirstName LIKE ? OR a.Surname LIKE ? OR a.NationalID LIKE ? OR (a.FirstName || ' ' || a.Surname) LIKE ?
        OR a.ApplicantID IN (SELECT ApplicantID FROM tblSkills WHERE SkillName LIKE ?))`);
      params.push(like, like, like, like, like);
    }
    if (f.vacancyId) {
      where.push(`(a.VacancyID = ? OR a.ApplicantID IN (SELECT ApplicantID FROM tblApplications WHERE VacancyID = ? AND Status <> 'Withdrawn'))`);
      params.push(f.vacancyId, f.vacancyId);
    }
    if (f.from) { where.push('a.DateApplied >= ?'); params.push(f.from); }
    if (f.to) { where.push('a.DateApplied <= ?'); params.push(f.to); }
    const sql = `${SUMMARY_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY a.Surname, a.FirstName`;
    return this.db.all<ApplicantRow>(sql, params).map(toSummary);
  }

  get(id: number): Applicant {
    const row = this.db.get<ApplicantRow>(`${SUMMARY_SELECT} WHERE a.ApplicantID = ?`, [id]);
    if (!row) throw new AppError('That applicant no longer exists.', 404);
    const { vacancyTitle: _omit, hasPortalAccount: _omit2, ...summary } = toSummary(row);
    return {
      ...summary,
      qualifications: this.db.all<any>('SELECT * FROM tblQualifications WHERE ApplicantID = ? ORDER BY LevelRank DESC, YearObtained', [id]).map((q) => ({
        qualificationId: q.QualificationID, qualLevel: q.QualLevel, levelRank: q.LevelRank, fieldOfStudy: q.FieldOfStudy, institution: q.Institution, yearObtained: q.YearObtained,
      })),
      experience: this.db.all<any>('SELECT * FROM tblExperience WHERE ApplicantID = ? ORDER BY StartDate', [id]).map((x) => ({
        experienceId: x.ExperienceID, jobTitle: x.JobTitle, employer: x.Employer, startDate: x.StartDate, endDate: x.EndDate,
      })),
      skills: this.db.all<{ SkillName: string }>('SELECT SkillName FROM tblSkills WHERE ApplicantID = ? ORDER BY SkillID', [id]).map((s) => s.SkillName),
    };
  }

  /** Inserts or updates an applicant and replaces its child rows in one transaction. */
  save(input: Applicant, id?: number): Applicant {
    const a = validateApplicant(input);
    const dup = this.db.get<{ ApplicantID: number; FirstName: string; Surname: string }>(
      'SELECT ApplicantID, FirstName, Surname FROM tblApplicants WHERE NationalID = ? AND ApplicantID IS NOT ?', [a.nationalId, id ?? null],
    );
    if (dup) throw new ValidationError({ nationalId: `National ID ${a.nationalId} is already recorded for ${dup.FirstName} ${dup.Surname}.` });
    if (a.vacancyId && !this.db.get('SELECT 1 FROM tblVacancies WHERE VacancyID = ?', [a.vacancyId])) {
      throw new ValidationError({ vacancyId: 'Choose a vacancy from the list.' });
    }

    const savedId = this.db.transaction(() => {
      const fields = [a.firstName, a.surname, a.nationalId, a.gender, a.phone, a.email, a.dateApplied, a.vacancyId];
      let applicantId: number;
      if (id) {
        const r = this.db.run(
          `UPDATE tblApplicants SET FirstName = ?, Surname = ?, NationalID = ?, Gender = ?, Phone = ?, Email = ?, DateApplied = ?, VacancyID = ?
           WHERE ApplicantID = ?`, [...fields, id]);
        if (!r.changes) throw new AppError('That applicant no longer exists.', 404);
        applicantId = id;
        for (const t of ['tblQualifications', 'tblExperience', 'tblSkills']) this.db.run(`DELETE FROM ${t} WHERE ApplicantID = ?`, [id]);
      } else {
        applicantId = this.db.run(
          `INSERT INTO tblApplicants (FirstName, Surname, NationalID, Gender, Phone, Email, DateApplied, VacancyID)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, fields).lastId;
      }
      for (const q of a.qualifications) {
        this.db.run(
          'INSERT INTO tblQualifications (ApplicantID, QualLevel, LevelRank, FieldOfStudy, Institution, YearObtained) VALUES (?, ?, ?, ?, ?, ?)',
          [applicantId, q.qualLevel, rankOfLevel(q.qualLevel)!, q.fieldOfStudy, q.institution, q.yearObtained]);
      }
      for (const x of a.experience) {
        this.db.run('INSERT INTO tblExperience (ApplicantID, JobTitle, Employer, StartDate, EndDate) VALUES (?, ?, ?, ?, ?)',
          [applicantId, x.jobTitle, x.employer, x.startDate, x.endDate]);
      }
      for (const s of a.skills) this.db.run('INSERT INTO tblSkills (ApplicantID, SkillName) VALUES (?, ?)', [applicantId, s]);
      return applicantId;
    });
    return this.get(savedId);
  }

  /** Deleting an applicant removes their qualifications, experience, skills, portal login and applications (cascade). */
  delete(id: number): void {
    const r = this.db.run('DELETE FROM tblApplicants WHERE ApplicantID = ?', [id]);
    if (!r.changes) throw new AppError('That applicant no longer exists.', 404);
  }

  /** Loads every applicant for screening with four queries, not one per applicant (500 in < 5 s).
   *  With a vacancy, only applicants linked to it (captured against it or applied through the portal). */
  loadProfiles(vacancyId?: number): ApplicantProfile[] {
    return vacancyId ? this.loadWhere(`WHERE ${LINKED_TO_VACANCY}`, [vacancyId, vacancyId]) : this.loadWhere('', []);
  }

  /** One applicant's screening profile (the portal's requirements check). */
  loadProfile(applicantId: number): ApplicantProfile | undefined {
    return this.loadWhere('WHERE ApplicantID = ?', [applicantId])[0];
  }

  private loadWhere(filter: string, p: number[]): ApplicantProfile[] {
    const childFilter = filter ? `WHERE ApplicantID IN (SELECT ApplicantID FROM tblApplicants ${filter})` : '';
    const profiles = new Map<number, ApplicantProfile>();
    for (const r of this.db.all<ApplicantRow>(`SELECT * FROM tblApplicants ${filter}`, p)) {
      profiles.set(r.ApplicantID, { applicantId: r.ApplicantID, name: `${r.FirstName} ${r.Surname}`, nationalId: r.NationalID, qualificationRanks: [], experience: [], skills: [] });
    }
    for (const q of this.db.all<{ ApplicantID: number; LevelRank: number }>(`SELECT ApplicantID, LevelRank FROM tblQualifications ${childFilter}`, p)) {
      profiles.get(q.ApplicantID)?.qualificationRanks.push(q.LevelRank);
    }
    for (const x of this.db.all<{ ApplicantID: number; StartDate: string; EndDate: string | null }>(`SELECT ApplicantID, StartDate, EndDate FROM tblExperience ${childFilter}`, p)) {
      profiles.get(x.ApplicantID)?.experience.push({ startDate: x.StartDate, endDate: x.EndDate });
    }
    for (const s of this.db.all<{ ApplicantID: number; SkillName: string }>(`SELECT ApplicantID, SkillName FROM tblSkills ${childFilter}`, p)) {
      profiles.get(s.ApplicantID)?.skills.push(s.SkillName);
    }
    return [...profiles.values()];
  }
}
