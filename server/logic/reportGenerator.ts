// Formats scored results for output. It never recalculates scores (blueprint §9.1).

import { levelOfRank, type ApplicantSummary, type ScreeningResult } from '../../shared/types';

function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  // Neutralise spreadsheet formula injection from captured text.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const toCsv = (rows: unknown[][]) => '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

const fmt = (n: number | null) => (n === null ? '' : n.toFixed(1));

export function shortlistCsv(r: ScreeningResult, preparedBy: string): string {
  const v = r.vacancy;
  const rows: unknown[][] = [
    ['Shortlist report', v.jobTitle],
    ['Department', v.department],
    ['Minimum qualification', levelOfRank(v.minQualRank)],
    ['Minimum years of experience', v.minYears],
    ['Mandatory skills', v.mandatorySkills.join('; ')],
    ['Desirable skills', v.desirableSkills.join('; ') || '(none)'],
    ['Weights (qualification / experience / skills)', `${v.weightQual} / ${v.weightExp} / ${v.weightSkills}`],
    ['Screened', r.screened], ['Shortlisted', r.shortlisted], ['Rejected', r.rejected],
    ['Prepared by', preparedBy], ['Generated', r.ranAt],
    [],
    ['Rank', 'Name', 'National ID', 'Qualification score', 'Experience score', 'Skills score', 'Total score'],
    ...r.candidates.filter((c) => c.eligible).map((c) => [c.rank, c.name, c.nationalId, fmt(c.qualScore), fmt(c.expScore), fmt(c.skillsScore), fmt(c.totalScore)]),
    [],
    ['Rejected', 'Name', 'National ID', 'Reason'],
    ...r.candidates.filter((c) => !c.eligible).map((c) => ['', c.name, c.nationalId, c.rejectionReasons.join('; ')]),
  ];
  return toCsv(rows);
}

export function applicantListCsv(list: ApplicantSummary[]): string {
  return toCsv([
    ['Applicant ID', 'First name', 'Surname', 'National ID', 'Gender', 'Phone', 'Email', 'Date applied', 'Vacancy'],
    ...list.map((a) => [a.applicantId, a.firstName, a.surname, a.nationalId, a.gender, a.phone, a.email, a.dateApplied, a.vacancyTitle ?? '']),
  ]);
}

export function csvFileName(base: string): string {
  return `${base.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')}-${new Date().toISOString().slice(0, 10)}.csv`;
}
