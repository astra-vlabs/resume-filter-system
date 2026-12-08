// Presence, format, range, list and consistency checks before any save (blueprint §12).

import { GENDERS, QUALIFICATION_LEVELS, ROLES, type Applicant, type FieldErrors, type Vacancy } from '../../shared/types';
import { ValidationError } from './errors';

const NATIONAL_ID = /^(\d{2})-?(\d{6,7})\s*([A-Z])\s*(\d{2})$/i;
const PHONE = /^\+?\d{9,15}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const blank = (v: unknown) => v === undefined || v === null || String(v).trim() === '';
const currentYear = () => new Date().getFullYear();

/** Zimbabwean national ID, normalised to "63-123456 A 42"; undefined if the format is wrong. */
export function normaliseNationalId(raw: string): string | undefined {
  const m = NATIONAL_ID.exec(raw.trim());
  return m ? `${m[1]}-${m[2]} ${m[3].toUpperCase()} ${m[4]}` : undefined;
}

function required(errors: FieldErrors, field: string, label: string, value: unknown) {
  if (blank(value)) errors[field] = `${label} is required.`;
}

function isDate(v: string) {
  return ISO_DATE.test(v) && !Number.isNaN(Date.parse(v));
}

export function validateApplicant(a: Applicant): Applicant {
  const e: FieldErrors = {};
  required(e, 'firstName', 'First name', a.firstName);
  required(e, 'surname', 'Surname', a.surname);
  required(e, 'nationalId', 'National ID', a.nationalId);
  required(e, 'gender', 'Gender', a.gender);
  required(e, 'phone', 'Phone', a.phone);
  required(e, 'dateApplied', 'Date applied', a.dateApplied);

  const nationalId = blank(a.nationalId) ? '' : normaliseNationalId(a.nationalId);
  if (nationalId === undefined) e.nationalId = 'National ID must be in the format 63-123456 A 42.';
  if (!blank(a.gender) && !(GENDERS as readonly string[]).includes(a.gender)) e.gender = 'Choose a gender from the list.';
  const phone = (a.phone ?? '').replace(/[\s-]/g, '');
  if (phone && !PHONE.test(phone)) e.phone = 'Phone must be 9–15 digits, with an optional leading +.';
  if (!blank(a.email) && !EMAIL.test(a.email.trim())) e.email = 'Email must contain one @ and a domain with a dot.';
  if (!blank(a.dateApplied) && !isDate(a.dateApplied)) e.dateApplied = 'Date applied is not a valid date.';

  a.qualifications.forEach((q, i) => {
    if (!QUALIFICATION_LEVELS.some((l) => l.level === q.qualLevel)) e[`qualifications.${i}.qualLevel`] = 'Choose a qualification level from the list.';
    if (q.yearObtained !== null && q.yearObtained !== undefined && !blank(q.yearObtained)) {
      const y = Number(q.yearObtained);
      if (!Number.isInteger(y) || y < 1950 || y > currentYear()) e[`qualifications.${i}.yearObtained`] = `Year obtained must be between 1950 and ${currentYear()}.`;
    }
  });

  a.experience.forEach((x, i) => {
    if (blank(x.jobTitle)) e[`experience.${i}.jobTitle`] = 'Job title is required.';
    if (blank(x.startDate) || !isDate(x.startDate)) e[`experience.${i}.startDate`] = 'Start date is required.';
    if (!blank(x.endDate) && (!isDate(x.endDate!) || x.endDate! < x.startDate)) e[`experience.${i}.endDate`] = 'End date cannot be before the start date.';
  });

  a.skills.forEach((s, i) => { if (blank(s)) e[`skills.${i}`] = 'Skill name is required.'; });

  if (Object.keys(e).length) throw new ValidationError(e);

  return {
    ...a,
    firstName: a.firstName.trim(),
    surname: a.surname.trim(),
    nationalId: nationalId!,
    phone,
    email: (a.email ?? '').trim(),
    vacancyId: a.vacancyId ? Number(a.vacancyId) : null,
    qualifications: a.qualifications.map((q) => ({
      ...q,
      fieldOfStudy: (q.fieldOfStudy ?? '').trim(),
      institution: (q.institution ?? '').trim(),
      yearObtained: blank(q.yearObtained) ? null : Number(q.yearObtained),
    })),
    experience: a.experience.map((x) => ({ ...x, jobTitle: x.jobTitle.trim(), employer: (x.employer ?? '').trim(), endDate: blank(x.endDate) ? null : x.endDate })),
    skills: [...new Map(a.skills.map((s) => [s.trim().toLowerCase(), s.trim()])).values()],
  };
}

export function validateVacancy(v: Vacancy): Vacancy {
  const e: FieldErrors = {};
  required(e, 'jobTitle', 'Job title', v.jobTitle);
  required(e, 'department', 'Department', v.department);

  const minQualRank = Number(v.minQualRank);
  if (!Number.isInteger(minQualRank) || minQualRank < 1 || minQualRank > 7) e.minQualRank = 'Choose a minimum qualification from the list.';
  const minYears = Number(v.minYears);
  if (blank(v.minYears) || Number.isNaN(minYears) || minYears < 0) e.minYears = 'Minimum years must be a number of 0 or more.';

  const weights = { weightQual: v.weightQual, weightExp: v.weightExp, weightSkills: v.weightSkills };
  for (const [k, raw] of Object.entries(weights)) {
    const n = Number(raw);
    if (blank(raw) || !Number.isInteger(n) || n < 0 || n > 100) e[k] = 'Each weight must be a whole number from 0 to 100.';
  }
  const total = Number(v.weightQual) + Number(v.weightExp) + Number(v.weightSkills);
  if (!e.weightQual && !e.weightExp && !e.weightSkills && total !== 100) e.weights = `Weights total ${total}; they must total 100.`;

  const clean = (list: string[]) => [...new Map((list ?? []).map((s) => s.trim()).filter(Boolean).map((s) => [s.toLowerCase(), s])).values()];
  const mandatorySkills = clean(v.mandatorySkills);
  const desirableSkills = clean(v.desirableSkills);
  const overlap = desirableSkills.filter((d) => mandatorySkills.some((m) => m.toLowerCase() === d.toLowerCase()));
  if (overlap.length) e.desirableSkills = `${overlap.join(', ')} is already mandatory.`;
  if ([...mandatorySkills, ...desirableSkills].some((s) => s.includes(';'))) e.mandatorySkills = 'Skill names cannot contain a semicolon.';
  if (v.status !== 'Open' && v.status !== 'Closed') e.status = 'Status must be Open or Closed.';

  if (Object.keys(e).length) throw new ValidationError(e);
  return {
    ...v,
    jobTitle: v.jobTitle.trim(),
    department: v.department.trim(),
    minQualRank,
    minYears,
    weightQual: Number(v.weightQual),
    weightExp: Number(v.weightExp),
    weightSkills: Number(v.weightSkills),
    mandatorySkills,
    desirableSkills,
  };
}

/** Portal sign-in email: trimmed and lower-cased so it matches however it is typed. */
export function validateEmail(raw: string, field = 'email'): string {
  const email = (raw ?? '').trim().toLowerCase();
  if (!email) throw new ValidationError({ [field]: 'Email is required.' });
  if (!EMAIL.test(email) || email.length > 254) throw new ValidationError({ [field]: 'Email must contain one @ and a domain with a dot.' });
  return email;
}

export function validatePassword(pw: string): void {
  if (!pw || pw.length < 8) throw new ValidationError({ password: 'Password must be at least 8 characters.' });
}

export function validateUser(u: { username: string; fullName: string; role: string }): void {
  const e: FieldErrors = {};
  required(e, 'username', 'Username', u.username);
  required(e, 'fullName', 'Full name', u.fullName);
  if (!(ROLES as readonly string[]).includes(u.role)) e.role = 'Choose a role from the list.';
  if (!blank(u.username) && !/^[a-z0-9._-]{3,30}$/i.test(u.username.trim())) e.username = 'Username must be 3–30 letters, digits, dots, dashes or underscores.';
  if (Object.keys(e).length) throw new ValidationError(e);
}
