import type { Database } from '../db/Database';
import type { Vacancy, VacancyStatus } from '../../shared/types';
import { AppError } from './errors';
import { validateVacancy } from './validation';

interface VacancyRow {
  VacancyID: number; JobTitle: string; Department: string; MinQualRank: number; MinYears: number;
  MandatorySkills: string; DesirableSkills: string; WeightQual: number; WeightExp: number; WeightSkills: number; Status: VacancyStatus;
}

const split = (s: string) => s.split(';').map((x) => x.trim()).filter(Boolean);
const join = (list: string[]) => list.join(';');

const toVacancy = (r: VacancyRow): Vacancy => ({
  vacancyId: r.VacancyID, jobTitle: r.JobTitle, department: r.Department, minQualRank: r.MinQualRank, minYears: r.MinYears,
  mandatorySkills: split(r.MandatorySkills), desirableSkills: split(r.DesirableSkills),
  weightQual: r.WeightQual, weightExp: r.WeightExp, weightSkills: r.WeightSkills, status: r.Status,
});

export class VacancyService {
  constructor(private db: Database) {}

  list(status?: VacancyStatus): (Vacancy & { applicantCount: number })[] {
    const rows = this.db.all<VacancyRow & { ApplicantCount: number }>(
      `SELECT v.*, (SELECT COUNT(*) FROM tblApplicants a WHERE a.VacancyID = v.VacancyID OR a.ApplicantID IN
         (SELECT p.ApplicantID FROM tblApplications p WHERE p.VacancyID = v.VacancyID AND p.Status <> 'Withdrawn')) AS ApplicantCount
       FROM tblVacancies v ${status ? 'WHERE v.Status = ?' : ''} ORDER BY v.Status DESC, v.JobTitle`, status ? [status] : []);
    return rows.map((r) => ({ ...toVacancy(r), applicantCount: r.ApplicantCount }));
  }

  get(id: number): Vacancy {
    const row = this.db.get<VacancyRow>('SELECT * FROM tblVacancies WHERE VacancyID = ?', [id]);
    if (!row) throw new AppError('That vacancy no longer exists.', 404);
    return toVacancy(row);
  }

  save(input: Vacancy, id?: number): Vacancy {
    const v = validateVacancy(input);
    const fields = [v.jobTitle, v.department, v.minQualRank, v.minYears, join(v.mandatorySkills), join(v.desirableSkills), v.weightQual, v.weightExp, v.weightSkills, v.status];
    if (id) {
      const r = this.db.run(
        `UPDATE tblVacancies SET JobTitle = ?, Department = ?, MinQualRank = ?, MinYears = ?, MandatorySkills = ?, DesirableSkills = ?,
         WeightQual = ?, WeightExp = ?, WeightSkills = ?, Status = ? WHERE VacancyID = ?`, [...fields, id]);
      if (!r.changes) throw new AppError('That vacancy no longer exists.', 404);
      return this.get(id);
    }
    const { lastId } = this.db.run(
      `INSERT INTO tblVacancies (JobTitle, Department, MinQualRank, MinYears, MandatorySkills, DesirableSkills, WeightQual, WeightExp, WeightSkills, Status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, fields);
    return this.get(lastId);
  }

  setStatus(id: number, status: VacancyStatus): Vacancy {
    const r = this.db.run('UPDATE tblVacancies SET Status = ? WHERE VacancyID = ?', [status, id]);
    if (!r.changes) throw new AppError('That vacancy no longer exists.', 404);
    return this.get(id);
  }
}
