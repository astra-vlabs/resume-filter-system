// Types and constants shared by the server and the client.

export const ROLES = ['Administrator', 'Officer', 'Manager'] as const;
export type Role = (typeof ROLES)[number];

export const GENDERS = ['Female', 'Male', 'Other'] as const;
export type Gender = (typeof GENDERS)[number];

/** Qualification levels ranked 1–7 so "at least a Diploma" is a numeric comparison (blueprint §10). */
export const QUALIFICATION_LEVELS = [
  { rank: 1, level: 'O-Level' },
  { rank: 2, level: 'A-Level' },
  { rank: 3, level: 'Certificate' },
  { rank: 4, level: 'Diploma' },
  { rank: 5, level: "Bachelor's Degree" },
  { rank: 6, level: "Master's Degree" },
  { rank: 7, level: 'Doctorate' },
] as const;
export type QualificationLevel = (typeof QUALIFICATION_LEVELS)[number]['level'];

export function rankOfLevel(level: string): number | undefined {
  return QUALIFICATION_LEVELS.find((q) => q.level === level)?.rank;
}
export function levelOfRank(rank: number): string {
  return QUALIFICATION_LEVELS.find((q) => q.rank === rank)?.level ?? `Rank ${rank}`;
}

export type VacancyStatus = 'Open' | 'Closed';

export interface SessionUser {
  userId: number;
  username: string;
  fullName: string;
  role: Role;
  mustChangePassword: boolean;
}

export interface User {
  userId: number;
  username: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  isLocked: boolean;
  failedAttempts: number;
  mustChangePassword: boolean;
}

export interface Qualification {
  qualificationId?: number;
  qualLevel: string;
  levelRank?: number;
  fieldOfStudy: string;
  institution: string;
  yearObtained: number | null;
}

export interface Experience {
  experienceId?: number;
  jobTitle: string;
  employer: string;
  startDate: string; // YYYY-MM-DD
  endDate: string | null; // null = current job
}

export interface Applicant {
  applicantId?: number;
  firstName: string;
  surname: string;
  nationalId: string;
  gender: string;
  phone: string;
  email: string;
  dateApplied: string; // YYYY-MM-DD
  vacancyId: number | null;
  qualifications: Qualification[];
  experience: Experience[];
  skills: string[];
}

export interface ApplicantSummary {
  applicantId: number;
  firstName: string;
  surname: string;
  nationalId: string;
  gender: string;
  phone: string;
  email: string;
  dateApplied: string;
  vacancyId: number | null;
  vacancyTitle: string | null;
  hasPortalAccount: boolean;
}

export interface Vacancy {
  vacancyId?: number;
  jobTitle: string;
  department: string;
  minQualRank: number;
  minYears: number;
  mandatorySkills: string[];
  desirableSkills: string[];
  weightQual: number;
  weightExp: number;
  weightSkills: number;
  status: VacancyStatus;
}

/** One result row of a screening run (blueprint §9.2 "Scored candidate"). */
export interface ScoredCandidate {
  applicantId: number;
  name: string;
  nationalId: string;
  highestQualRank: number;
  yearsExperience: number;
  eligible: boolean;
  rejectionReasons: string[];
  qualScore: number | null;
  expScore: number | null;
  skillsScore: number | null;
  totalScore: number | null;
  rank: number | null;
  desirableHeld: string[];
}

export interface ScreeningResult {
  vacancy: Vacancy;
  ranAt: string;
  screened: number;
  shortlisted: number;
  rejected: number;
  candidates: ScoredCandidate[]; // eligible (ranked) first, then rejected
}

export interface ShortlistReport extends ScreeningResult {
  preparedBy: string;
}

/** Field-keyed validation messages, shown beside the field concerned. */
export type FieldErrors = Record<string, string>;

// ── Applicant self-service portal ────────────────────────────────────

export const APPLICATION_STATUSES = ['Submitted', 'Shortlisted', 'Unsuccessful', 'Withdrawn'] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** The signed-in applicant, as the portal sees them. */
export interface PortalAccount {
  accountId: number;
  email: string;
  hasProfile: boolean;
  displayName: string | null;
  mustChangePassword: boolean;
}

/** A vacancy as shown to the public: requirements only, never the internal weights. */
export interface PublicVacancy {
  vacancyId: number;
  jobTitle: string;
  department: string;
  minQualification: string;
  minYears: number;
  mandatorySkills: string[];
  desirableSkills: string[];
  status: VacancyStatus;
}

/** Whether a profile passes a vacancy's minimum requirements (the scoring engine's filter stage).
 *  The detail compares the applicant's own profile with the public requirements; it never includes scores. */
export interface RequirementCheck {
  meets: boolean;
  reasons: string[];
  detail?: {
    qualification: { yours: number; required: number }; // ranks 0-7 (0 = none recorded)
    experience: { yours: number; required: number };    // years
    mandatory: { skill: string; held: boolean }[];
    desirable: { skill: string; held: boolean }[];
  };
}

/** The applicant's own profile in numbers, for the portal's "at a glance" card. */
export interface ProfileSummary {
  totalYears: number;
  highestRank: number;
  skills: number;
  jobs: { jobTitle: string; employer: string; years: number; current: boolean }[];
}

export interface Application {
  applicationId: number;
  applicantId: number;
  applicantName: string;
  vacancyId: number;
  jobTitle: string;
  department: string;
  vacancyStatus: VacancyStatus;
  appliedAt: string;
  status: ApplicationStatus;
}

/** A portal account as HR sees it. */
export interface PortalAccountSummary {
  accountId: number;
  email: string;
  applicantId: number | null;
  applicantName: string | null;
  nationalId: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  isActive: boolean;
  isLocked: boolean;
  mustChangePassword: boolean;
  applications: number;
}

export interface PortalInfo {
  enabled: boolean;
  urls: string[];
}

// ── Dashboard (home page charts) ─────────────────────────────────────

export interface DashboardStats {
  asOf: string;
  totals: {
    applicants: number;
    openVacancies: number;
    closedVacancies: number;
    portalAccounts: number;
    activeApplications: number; // portal applications not withdrawn
    shortlisted: number;
  };
  /** New applicants per week (by date applied), oldest first, weeks starting Monday. */
  weekly: { weekStart: string; applicants: number }[];
  /** Applicants linked to each open vacancy, most first. */
  perVacancy: { vacancyId: number; jobTitle: string; applicants: number }[];
  /** Applicants by highest qualification; rank 0 = none recorded. */
  qualifications: { rank: number; level: string; applicants: number }[];
  applicationStatus: { status: ApplicationStatus; count: number }[];
}
