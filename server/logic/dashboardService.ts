// Aggregates for the home-page dashboard. Counts only: no scores (those come from screening).

import type { Database } from '../db/Database';
import { APPLICATION_STATUSES, QUALIFICATION_LEVELS, type ApplicationStatus, type DashboardStats } from '../../shared/types';
import type { VacancyService } from './vacancyService';

const WEEKS = 12;
const DAY = 86_400_000;
const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Monday of the week containing `iso` (UTC dates, matching the stored YYYY-MM-DD). */
function mondayOf(iso: string): number {
  const t = Date.parse(`${iso}T00:00:00Z`);
  return t - ((new Date(t).getUTCDay() + 6) % 7) * DAY;
}

export class DashboardService {
  constructor(private db: Database, private vacancies: VacancyService) {}

  stats(asOf: string = new Date().toISOString().slice(0, 10)): DashboardStats {
    const count = (sql: string, params: (string | number)[] = []) => this.db.get<{ n: number }>(sql, params)!.n;

    const firstWeek = mondayOf(asOf) - (WEEKS - 1) * 7 * DAY;
    const weekly = Array.from({ length: WEEKS }, (_, i) => ({ weekStart: isoDay(firstWeek + i * 7 * DAY), applicants: 0 }));
    for (const r of this.db.all<{ DateApplied: string; n: number }>(
      'SELECT DateApplied, COUNT(*) AS n FROM tblApplicants WHERE DateApplied >= ? AND DateApplied <= ? GROUP BY DateApplied',
      [isoDay(firstWeek), asOf])) {
      const i = Math.floor((mondayOf(r.DateApplied) - firstWeek) / (7 * DAY));
      if (weekly[i]) weekly[i].applicants += r.n;
    }

    const byRank = new Map<number, number>();
    for (const r of this.db.all<{ r: number; n: number }>(`
      SELECT r, COUNT(*) AS n FROM (
        SELECT COALESCE(MAX(q.LevelRank), 0) AS r FROM tblApplicants a
        LEFT JOIN tblQualifications q ON q.ApplicantID = a.ApplicantID GROUP BY a.ApplicantID
      ) GROUP BY r`)) byRank.set(r.r, r.n);

    const byStatus = new Map(this.db.all<{ Status: ApplicationStatus; n: number }>(
      'SELECT Status, COUNT(*) AS n FROM tblApplications GROUP BY Status').map((r) => [r.Status, r.n]));

    const open = this.vacancies.list('Open');
    return {
      asOf,
      totals: {
        applicants: count('SELECT COUNT(*) AS n FROM tblApplicants'),
        openVacancies: open.length,
        closedVacancies: count(`SELECT COUNT(*) AS n FROM tblVacancies WHERE Status = 'Closed'`),
        portalAccounts: count('SELECT COUNT(*) AS n FROM tblApplicantAccounts'),
        activeApplications: count(`SELECT COUNT(*) AS n FROM tblApplications WHERE Status <> 'Withdrawn'`),
        shortlisted: byStatus.get('Shortlisted') ?? 0,
      },
      weekly,
      perVacancy: open.map((v) => ({ vacancyId: v.vacancyId!, jobTitle: v.jobTitle, applicants: v.applicantCount }))
        .sort((a, b) => b.applicants - a.applicants || a.jobTitle.localeCompare(b.jobTitle)),
      qualifications: [
        { rank: 0, level: 'None recorded', applicants: byRank.get(0) ?? 0 },
        ...QUALIFICATION_LEVELS.map((q) => ({ rank: q.rank, level: q.level, applicants: byRank.get(q.rank) ?? 0 })),
      ],
      applicationStatus: APPLICATION_STATUSES.map((status) => ({ status, count: byStatus.get(status) ?? 0 })),
    };
  }
}
