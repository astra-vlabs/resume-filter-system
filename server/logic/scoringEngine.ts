// The scoring rules live here and nowhere else (blueprint §8, §9.1).
// Pure functions: no database or HTTP access, so the rules can be unit tested in isolation.

import type { ScoredCandidate, ScreeningResult, Vacancy } from '../../shared/types';

export interface ApplicantProfile {
  applicantId: number;
  name: string;
  nationalId: string;
  qualificationRanks: number[];
  experience: { startDate: string; endDate: string | null }[];
  skills: string[];
}

export class WeightsError extends Error {}

const norm = (s: string) => s.trim().toLowerCase();
const round2 = (n: number) => Math.round(n * 100) / 100;

function parseDate(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return { y, m, d };
}

/** Whole months between two dates; a partial month does not count. */
export function monthsBetween(startIso: string, endIso: string): number {
  const s = parseDate(startIso);
  const e = parseDate(endIso);
  let months = (e.y - s.y) * 12 + (e.m - s.m);
  if (e.d < s.d) months -= 1;
  return Math.max(0, months);
}

/** Total years of experience; a blank end date means the job is current and runs to `asOf`. */
export function totalYears(experience: ApplicantProfile['experience'], asOf: string): number {
  const months = experience.reduce((sum, job) => sum + monthsBetween(job.startDate, job.endDate || asOf), 0);
  return round2(months / 12);
}

export function qualificationScore(highestRank: number, minRank: number): number {
  return Math.min(100, 70 + 15 * (highestRank - minRank));
}

export function experienceScore(years: number, minYears: number): number {
  return round2(Math.min(100, (years / (minYears + 2)) * 100));
}

/** 60 for the mandatory skills (every eligible applicant holds them) + 40 × share of desirable skills held.
 *  A vacancy with no desirable skills scores 100, which avoids division by zero. */
export function skillsScore(desirableHeld: number, desirableListed: number): number {
  if (desirableListed === 0) return 100;
  return round2(60 + 40 * (desirableHeld / desirableListed));
}

export function weightedTotal(v: Pick<Vacancy, 'weightQual' | 'weightExp' | 'weightSkills'>, q: number, e: number, s: number): number {
  return round2((v.weightQual * q + v.weightExp * e + v.weightSkills * s) / 100);
}

export function assertWeights(v: Pick<Vacancy, 'weightQual' | 'weightExp' | 'weightSkills'>): void {
  const total = v.weightQual + v.weightExp + v.weightSkills;
  if (total !== 100) throw new WeightsError(`The vacancy weights total ${total}; they must total 100 before screening can run.`);
}

function uniqueSkills(list: string[]): string[] {
  const seen = new Map<string, string>();
  for (const s of list) if (s.trim() && !seen.has(norm(s))) seen.set(norm(s), s.trim());
  return [...seen.values()];
}

/** Stage 1 (filter) and stage 2 (score), then rank highest total first (blueprint §7.2). */
export function screen(vacancy: Vacancy, applicants: ApplicantProfile[], asOf: string = new Date().toISOString().slice(0, 10)): ScreeningResult {
  assertWeights(vacancy);
  const mandatory = uniqueSkills(vacancy.mandatorySkills);
  const desirable = uniqueSkills(vacancy.desirableSkills);

  const results: ScoredCandidate[] = applicants.map((a) => {
    const held = new Set(a.skills.map(norm));
    const highestQualRank = a.qualificationRanks.length ? Math.max(...a.qualificationRanks) : 0;
    const yearsExperience = totalYears(a.experience, asOf);

    const reasons: string[] = [];
    if (highestQualRank < vacancy.minQualRank) reasons.push('Below minimum qualification');
    if (yearsExperience < vacancy.minYears) reasons.push('Below minimum experience');
    const missing = mandatory.filter((s) => !held.has(norm(s)));
    if (missing.length) reasons.push(`${missing.join(', ')} missing`);

    const base = { applicantId: a.applicantId, name: a.name, nationalId: a.nationalId, highestQualRank, yearsExperience, rank: null };
    if (reasons.length) {
      return { ...base, eligible: false, rejectionReasons: reasons, qualScore: null, expScore: null, skillsScore: null, totalScore: null, desirableHeld: [] };
    }

    const desirableHeld = desirable.filter((s) => held.has(norm(s)));
    const q = qualificationScore(highestQualRank, vacancy.minQualRank);
    const e = experienceScore(yearsExperience, vacancy.minYears);
    const s = skillsScore(desirableHeld.length, desirable.length);
    return { ...base, eligible: true, rejectionReasons: [], qualScore: q, expScore: e, skillsScore: s, totalScore: weightedTotal(vacancy, q, e, s), desirableHeld };
  });

  const eligible = results
    .filter((r) => r.eligible)
    .sort((x, y) => y.totalScore! - x.totalScore! || x.name.localeCompare(y.name));
  // Equal totals share a rank (1, 2, 2, 4).
  eligible.forEach((r, i) => {
    r.rank = i > 0 && r.totalScore === eligible[i - 1].totalScore ? eligible[i - 1].rank : i + 1;
  });
  const rejected = results.filter((r) => !r.eligible).sort((x, y) => x.name.localeCompare(y.name));

  return {
    vacancy,
    ranAt: new Date().toISOString(),
    screened: results.length,
    shortlisted: eligible.length,
    rejected: rejected.length,
    candidates: [...eligible, ...rejected],
  };
}
