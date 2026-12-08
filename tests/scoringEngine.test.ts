import { describe, expect, it } from 'vitest';
import { rankOfLevel, type Vacancy } from '../shared/types';
import {
  experienceScore, monthsBetween, qualificationScore, screen, skillsScore, totalYears, WeightsError,
  type ApplicantProfile,
} from '../server/logic/scoringEngine';
import { REFERENCE_APPLICANTS, SHIFT_SUPERVISOR } from '../server/scripts/referenceData';

const AS_OF = '2026-10-13';

const profiles: ApplicantProfile[] = REFERENCE_APPLICANTS.map((a, i) => ({
  applicantId: i + 1,
  name: `${a.firstName} ${a.surname}`,
  nationalId: a.nationalId,
  qualificationRanks: a.qualifications.map((q) => rankOfLevel(q.qualLevel)!),
  experience: a.experience,
  skills: a.skills,
}));

const byName = (r: ReturnType<typeof screen>, name: string) => r.candidates.find((c) => c.name === name)!;

describe('component rules', () => {
  it('qualification: 70 at minimum, +15 per level, capped at 100', () => {
    expect(qualificationScore(4, 4)).toBe(70);
    expect(qualificationScore(5, 4)).toBe(85);
    expect(qualificationScore(7, 4)).toBe(100);
  });
  it('experience: years / (min + 2) × 100, capped', () => {
    expect(experienceScore(3, 2)).toBe(75);
    expect(experienceScore(10, 2)).toBe(100);
  });
  it('skills: 60 + 40 × share of desirable; 100 when none listed', () => {
    expect(skillsScore(1, 2)).toBe(80);
    expect(skillsScore(0, 0)).toBe(100);
  });
  it('counts whole months and treats a blank end date as current', () => {
    expect(monthsBetween('2020-01-15', '2021-01-14')).toBe(11);
    expect(totalYears([{ startDate: '2024-10-13', endDate: null }], AS_OF)).toBe(2);
  });
});

describe('reference case — Shift Supervisor (blueprint §8)', () => {
  const result = screen(SHIFT_SUPERVISOR, profiles, AS_OF);

  it('T15: totals 95.5 / 75.0 / 63.5', () => {
    expect(byName(result, 'Rudo Chikwanha').totalScore).toBe(95.5);
    expect(byName(result, 'Tendai Moyo').totalScore).toBe(75);
    expect(byName(result, 'Chiedza Mutasa').totalScore).toBe(63.5);
  });

  it('T16: ranks A2, A1, A6', () => {
    const ranked = result.candidates.filter((c) => c.eligible).map((c) => [c.name, c.rank]);
    expect(ranked).toEqual([['Rudo Chikwanha', 1], ['Tendai Moyo', 2], ['Chiedza Mutasa', 3]]);
  });

  it('T12–T14: rejects A3 (experience), A4 (qualification), A5 (Cash handling)', () => {
    expect(byName(result, 'Farai Ndlovu').rejectionReasons).toEqual(['Below minimum experience']);
    expect(byName(result, 'Tapiwa Sibanda').rejectionReasons).toEqual(['Below minimum qualification']);
    expect(byName(result, 'Nyasha Dube').rejectionReasons).toEqual(['Cash handling missing']);
  });

  it('reports screened / shortlisted / rejected counts', () => {
    expect([result.screened, result.shortlisted, result.rejected]).toEqual([6, 3, 3]);
  });

  it('compares skills without regard to case', () => {
    const shouty = { ...profiles[4], skills: [...profiles[4].skills, 'CASH HANDLING'] };
    expect(screen(SHIFT_SUPERVISOR, [shouty], AS_OF).candidates[0].eligible).toBe(true);
  });
});

describe('guards', () => {
  it('T10: refuses to screen when weights do not total 100', () => {
    const bad: Vacancy = { ...SHIFT_SUPERVISOR, weightSkills: 20 };
    expect(() => screen(bad, profiles, AS_OF)).toThrow(WeightsError);
  });
  it('T17: nobody qualifies → zero shortlisted', () => {
    const r = screen({ ...SHIFT_SUPERVISOR, minQualRank: 7 }, profiles, AS_OF);
    expect(r.shortlisted).toBe(0);
  });
  it('T20: screens 500 applicants well under 5 seconds', () => {
    const many = Array.from({ length: 500 }, (_, i) => ({ ...profiles[i % 6], applicantId: i + 1, name: `Applicant ${i}` }));
    const t = performance.now();
    expect(screen(SHIFT_SUPERVISOR, many, AS_OF).screened).toBe(500);
    expect(performance.now() - t).toBeLessThan(5000);
  });
});
