// Applicant self-service portal: accounts, profile, applications, and HR's control over them.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp, createContext, createPortalApp, type AppContext } from '../server/app';
import { REFERENCE_APPLICANTS, SHIFT_SUPERVISOR } from '../server/scripts/referenceData';
import type { Applicant } from '../shared/types';

let dir: string;
let ctx: AppContext;
let staffServer: Server;
let portalServer: Server;
let staffBase: string;
let portalBase: string;

async function call(base: string, method: string, url: string, token?: string, body?: unknown) {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = text;
  try { json = JSON.parse(text); } catch { /* html */ }
  return { status: res.status, body: json, headers: res.headers };
}
const portal = (method: string, url: string, token?: string, body?: unknown) => call(portalBase, method, `/api/portal${url}`, token, body);
const staff = (method: string, url: string, token?: string, body?: unknown) => call(staffBase, method, `/api${url}`, token, body);

let admin: string;
let vacancyId: number;
let closedVacancyId: number;

const profile = (overrides: Partial<Applicant> = {}): Applicant => ({
  ...REFERENCE_APPLICANTS.find((a) => a.firstName === 'Tendai')!, // A1 in the reference case: eligible for Shift Supervisor
  nationalId: '58-111222 K 33',
  vacancyId: null,
  ...overrides,
});

async function register(email: string, password = 'Applicant1') {
  const r = await portal('POST', '/register', undefined, { email, password });
  expect(r.status).toBe(201);
  return r.body.token as string;
}

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfs-portal-'));
  process.env.RFS_LOG_DIR = path.join(dir, 'logs');
  ctx = createContext(path.join(dir, 'test.sqlite'), path.join(dir, 'backups'), { portalAttemptLimit: 1000 });
  staffServer = createApp(ctx).listen(0);
  portalServer = createPortalApp(ctx).listen(0);
  staffBase = `http://127.0.0.1:${(staffServer.address() as AddressInfo).port}`;
  portalBase = `http://127.0.0.1:${(portalServer.address() as AddressInfo).port}`;

  const t = (await staff('POST', '/auth/login', undefined, { username: 'admin', password: 'admin123' })).body.token;
  await staff('POST', '/auth/change-password', t, { currentPassword: 'admin123', newPassword: 'StrongPass1' });
  admin = (await staff('POST', '/auth/login', undefined, { username: 'admin', password: 'StrongPass1' })).body.token;
  vacancyId = (await staff('POST', '/vacancies', admin, SHIFT_SUPERVISOR)).body.vacancyId;
  closedVacancyId = (await staff('POST', '/vacancies', admin, { ...SHIFT_SUPERVISOR, jobTitle: 'Old Role', status: 'Closed' })).body.vacancyId;
});

afterAll(() => {
  staffServer?.close();
  portalServer?.close();
  ctx?.db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('public vacancy listing', () => {
  it('shows open vacancies without signing in, and never the internal weights', async () => {
    const r = await portal('GET', '/vacancies');
    expect(r.status).toBe(200);
    expect(r.body.map((v: any) => v.vacancyId)).toEqual([vacancyId]);
    expect(r.body[0].minQualification).toBe('Diploma');
    expect(r.body[0]).not.toHaveProperty('weightQual');
    expect((await portal('GET', `/vacancies/${closedVacancyId}`)).status).toBe(404);
  });
});

describe('the portal server exposes no staff API', () => {
  it('returns 404 for staff endpoints, even with a valid staff token', async () => {
    expect((await call(portalBase, 'POST', '/api/auth/login', undefined, { username: 'admin', password: 'StrongPass1' })).status).toBe(404);
    expect((await call(portalBase, 'GET', '/api/applicants', admin)).status).toBe(404);
  });

  it('keeps applicant and staff sessions apart', async () => {
    const token = await register('apart@example.com');
    expect((await staff('GET', '/applicants', token)).status).toBe(401);
    expect((await portal('GET', '/me', admin)).status).toBe(401);
  });

  it('sends security headers', async () => {
    const r = await portal('GET', '/vacancies');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  });
});

describe('registration and sign-in', () => {
  it('registers, rejects a duplicate email in any case, and validates input', async () => {
    await register('Chipo@Example.com');
    const dup = await portal('POST', '/register', undefined, { email: 'chipo@example.COM', password: 'Applicant1' });
    expect(dup.status).toBe(400);
    expect(dup.body.fieldErrors.email).toMatch(/already exists/);
    expect((await portal('POST', '/register', undefined, { email: 'not-an-email', password: 'Applicant1' })).body.fieldErrors.email).toBeTruthy();
    expect((await portal('POST', '/register', undefined, { email: 'short@example.com', password: 'short' })).body.fieldErrors.password).toBeTruthy();
  });

  it('signs in case-insensitively and gives the same message for an unknown email or a wrong password', async () => {
    expect((await portal('POST', '/login', undefined, { email: 'CHIPO@example.com', password: 'Applicant1' })).status).toBe(200);
    const unknown = await portal('POST', '/login', undefined, { email: 'nobody@example.com', password: 'Applicant1' });
    const wrong = await portal('POST', '/login', undefined, { email: 'chipo@example.com', password: 'Wrong1234' });
    expect(unknown.status).toBe(401);
    expect(wrong.body.message).toBe(unknown.body.message);
  });

  it('locks an account for a while after five wrong passwords, and HR can unlock it', async () => {
    await register('locked@example.com');
    for (let i = 0; i < 4; i++) expect((await portal('POST', '/login', undefined, { email: 'locked@example.com', password: 'nope-nope' })).status).toBe(401);
    expect((await portal('POST', '/login', undefined, { email: 'locked@example.com', password: 'nope-nope' })).status).toBe(403);
    expect((await portal('POST', '/login', undefined, { email: 'locked@example.com', password: 'Applicant1' })).status).toBe(403);

    const acct = (await staff('GET', '/portal-accounts', admin)).body.find((a: any) => a.email === 'locked@example.com');
    expect(acct.isLocked).toBe(true);
    await staff('POST', `/portal-accounts/${acct.accountId}/unlock`, admin);
    expect((await portal('POST', '/login', undefined, { email: 'locked@example.com', password: 'Applicant1' })).status).toBe(200);
  });

  it('limits sign-in attempts per address', async () => {
    const { attemptLimiter } = await import('../server/routes/portal');
    const limiter = attemptLimiter(2, 60_000);
    const results: unknown[] = [];
    for (let i = 0; i < 3; i++) limiter({ ip: '10.0.0.1' } as any, {} as any, (err?: unknown) => results.push(err));
    expect(results.slice(0, 2)).toEqual([undefined, undefined]);
    expect((results[2] as any).status).toBe(429);
  });
});

describe('profile and applications', () => {
  let token: string;

  beforeAll(async () => { token = await register('tendai@example.com'); });

  it('cannot apply before the profile is complete', async () => {
    expect((await portal('GET', '/me', token)).body.hasProfile).toBe(false);
    expect((await portal('GET', '/profile', token)).body).toBeNull();
    expect((await portal('POST', '/applications', token, { vacancyId })).status).toBe(409);
  });

  it('saves the profile with the same validation HR uses; email is the sign-in email', async () => {
    const bad = await portal('PUT', '/profile', token, profile({ surname: '', email: 'ignored@example.com' }));
    expect(bad.status).toBe(400);
    expect(bad.body.fieldErrors.surname).toBeTruthy();

    const r = await portal('PUT', '/profile', token, profile({ email: 'ignored@example.com', vacancyId: closedVacancyId }));
    expect(r.status).toBe(200);
    expect(r.body.email).toBe('tendai@example.com');
    expect(r.body.vacancyId).toBeNull(); // HR-controlled field, not settable by the applicant
    expect(r.body.nationalId).toBe('58-111222 K 33');
    expect((await portal('GET', '/me', token)).body).toMatchObject({ hasProfile: true, displayName: 'Tendai Moyo' });
  });

  it('does not reveal whose record a duplicate National ID belongs to', async () => {
    await staff('POST', '/applicants', admin, { ...profile(), nationalId: '70-999888 Z 11', firstName: 'Secret', surname: 'Person' });
    const other = await register('other@example.com');
    const r = await portal('PUT', '/profile', other, profile({ nationalId: '70-999888 Z 11' }));
    expect(r.status).toBe(400);
    expect(r.body.fieldErrors.nationalId).toMatch(/contact Simbisa Brands HR/);
    expect(JSON.stringify(r.body)).not.toMatch(/Secret|Person/);
  });

  it('checks requirements without revealing scores', async () => {
    const r = await portal('GET', `/vacancies/${vacancyId}/check`, token);
    expect(r.body).toMatchObject({ meets: true, reasons: [] });
    expect(r.body.detail.qualification.required).toBe(4);
    expect(r.body.detail.qualification.yours).toBeGreaterThanOrEqual(4);
    expect(r.body.detail.experience.yours).toBeGreaterThanOrEqual(2);
    expect(r.body.detail.mandatory.every((m: any) => m.held)).toBe(true);
    expect(JSON.stringify(r.body)).not.toMatch(/score|rank"|weight/i);
  });

  it("summarises the applicant's own profile with the screening rules", async () => {
    const s = (await portal('GET', '/profile/summary', token)).body;
    const p = (await portal('GET', '/profile', token)).body;
    expect(s.jobs).toHaveLength(p.experience.length);
    expect(s.totalYears).toBeCloseTo(s.jobs.reduce((n: number, j: any) => n + j.years, 0), 1);
    expect(s.highestRank).toBe(Math.max(...p.qualifications.map((q: any) => q.levelRank)));
    expect(s.skills).toBe(p.skills.length);
  });

  it('applies, refuses a duplicate or a closed vacancy, withdraws and re-applies', async () => {
    const a = await portal('POST', '/applications', token, { vacancyId });
    expect(a.status).toBe(201);
    expect(a.body.status).toBe('Submitted');
    expect((await portal('POST', '/applications', token, { vacancyId })).status).toBe(400);
    expect((await portal('POST', '/applications', token, { vacancyId: closedVacancyId })).body.message).toMatch(/closed/);

    expect((await portal('POST', `/applications/${a.body.applicationId}/withdraw`, token)).body.status).toBe('Withdrawn');
    expect((await portal('POST', '/applications', token, { vacancyId })).body.status).toBe('Submitted');
    expect((await portal('GET', '/applications', token)).body).toHaveLength(1);
  });

  it('cannot withdraw someone else\'s application', async () => {
    const mine = (await portal('GET', '/applications', token)).body[0];
    const other = await register('nosy@example.com');
    await portal('PUT', '/profile', other, profile({ nationalId: '44-555666 B 77' }));
    expect((await portal('POST', `/applications/${mine.applicationId}/withdraw`, other)).status).toBe(404);
  });

  it('puts portal applicants into "only linked applicants" screening and HR lists', async () => {
    const screening = await staff('POST', `/screening/${vacancyId}`, admin, { onlyLinked: true });
    expect(screening.body.candidates.map((c: any) => c.name)).toContain('Tendai Moyo');
    const vacancies = await staff('GET', '/vacancies', admin);
    expect(vacancies.body.find((v: any) => v.vacancyId === vacancyId).applicantCount).toBeGreaterThanOrEqual(1);
    const list = await staff('GET', `/applicants?vacancyId=${vacancyId}`, admin);
    expect(list.body.find((x: any) => x.surname === 'Moyo').hasPortalAccount).toBe(true);
  });

  it('lets HR see the account and applications, set the outcome, and the applicant sees it', async () => {
    const me = (await portal('GET', '/profile', token)).body;
    const view = await staff('GET', `/applicants/${me.applicantId}/portal`, admin);
    expect(view.body.account.email).toBe('tendai@example.com');
    expect(view.body.applications).toHaveLength(1);
    await staff('POST', `/applications/${view.body.applications[0].applicationId}/status`, admin, { status: 'Shortlisted' });
    expect((await portal('GET', '/applications', token)).body[0].status).toBe('Shortlisted');
    expect((await staff('POST', `/applications/${view.body.applications[0].applicationId}/status`, admin, { status: 'Hired!' })).status).toBe(400);
  });

  it('lets HR edit the same record the applicant manages', async () => {
    const me = (await portal('GET', '/profile', token)).body;
    await staff('PUT', `/applicants/${me.applicantId}`, admin, { ...me, phone: '+263771234567' });
    expect((await portal('GET', '/profile', token)).body.phone).toBe('+263771234567');
  });
});

describe('account self-management', () => {
  it('changes password and email; the profile email follows', async () => {
    const token = await register('mover@example.com');
    await portal('PUT', '/profile', token, profile({ nationalId: '12-345678 C 90' }));
    expect((await portal('POST', '/account/password', token, { currentPassword: 'wrong', newPassword: 'NewPass123' })).status).toBe(400);
    expect((await portal('POST', '/account/password', token, { currentPassword: 'Applicant1', newPassword: 'NewPass123' })).status).toBe(200);
    expect((await portal('POST', '/account/email', token, { password: 'NewPass123', email: 'tendai@example.com' })).status).toBe(400);
    const r = await portal('POST', '/account/email', token, { password: 'NewPass123', email: 'Moved@Example.com' });
    expect(r.body.email).toBe('moved@example.com');
    expect((await portal('GET', '/profile', token)).body.email).toBe('moved@example.com');
    expect((await portal('POST', '/login', undefined, { email: 'moved@example.com', password: 'NewPass123' })).status).toBe(200);
  });

  it('deletes the account, profile and applications, with the password', async () => {
    const token = await register('leaver@example.com');
    const saved = (await portal('PUT', '/profile', token, profile({ nationalId: '23-456789 D 01' }))).body;
    await portal('POST', '/applications', token, { vacancyId });
    expect((await portal('POST', '/account/delete', token, { password: 'wrong' })).status).toBe(400);
    expect((await portal('POST', '/account/delete', token, { password: 'Applicant1' })).status).toBe(200);
    expect((await portal('GET', '/me', token)).status).toBe(401);
    expect((await staff('GET', `/applicants/${saved.applicantId}`, admin)).status).toBe(404);
    expect((await portal('POST', '/login', undefined, { email: 'leaver@example.com', password: 'Applicant1' })).status).toBe(401);
  });
});

describe('HR control of portal accounts', () => {
  it('disables an account, which ends its session at once', async () => {
    const token = await register('disabled@example.com');
    const acct = (await staff('GET', '/portal-accounts', admin)).body.find((a: any) => a.email === 'disabled@example.com');
    await staff('POST', `/portal-accounts/${acct.accountId}/active`, admin, { isActive: false });
    expect((await portal('GET', '/me', token)).status).toBe(401);
    expect((await portal('POST', '/login', undefined, { email: 'disabled@example.com', password: 'Applicant1' })).body.message).toMatch(/disabled/);
    await staff('POST', `/portal-accounts/${acct.accountId}/active`, admin, { isActive: true });
    expect((await portal('POST', '/login', undefined, { email: 'disabled@example.com', password: 'Applicant1' })).status).toBe(200);
  });

  it('resets a forgotten password to a temporary one that must be changed', async () => {
    await register('forgot@example.com');
    const acct = (await staff('GET', '/portal-accounts', admin)).body.find((a: any) => a.email === 'forgot@example.com');
    await staff('POST', `/portal-accounts/${acct.accountId}/reset-password`, admin, { password: 'TempPass99' });
    const t = (await portal('POST', '/login', undefined, { email: 'forgot@example.com', password: 'TempPass99' })).body.token;
    expect((await portal('GET', '/me', t)).body.mustChangePassword).toBe(true);
    expect((await portal('GET', '/profile', t)).status).toBe(403);
    await portal('POST', '/account/password', t, { currentPassword: 'TempPass99', newPassword: 'Remembered1' });
    expect((await portal('GET', '/profile', t)).status).toBe(200);
  });

  it('links an account to an applicant HR captured from a paper CV', async () => {
    const paper = (await staff('POST', '/applicants', admin, { ...profile(), nationalId: '31-246810 E 55', firstName: 'Paper', surname: 'Applicant' })).body;
    const token = await register('paper@example.com');
    const acct = (await staff('GET', '/portal-accounts', admin)).body.find((a: any) => a.email === 'paper@example.com');
    expect((await staff('POST', `/portal-accounts/${acct.accountId}/link`, admin, { applicantId: paper.applicantId })).status).toBe(200);
    const me = (await portal('GET', '/profile', token)).body;
    expect(me.applicantId).toBe(paper.applicantId);
    expect(me.email).toBe('paper@example.com');
  });

  it('deleting the applicant in HR also removes their portal login', async () => {
    const token = await register('removed@example.com');
    const saved = (await portal('PUT', '/profile', token, profile({ nationalId: '41-135791 F 66' }))).body;
    await staff('DELETE', `/applicants/${saved.applicantId}`, admin);
    expect((await portal('GET', '/me', token)).status).toBe(401);
    expect((await staff('GET', '/portal-accounts', admin)).body.some((a: any) => a.email === 'removed@example.com')).toBe(false);
  });

  it('Managers cannot manage portal accounts', async () => {
    await staff('POST', '/users', admin, { username: 'mgr', fullName: 'Manager', role: 'Manager', isActive: true, password: 'TempPass1' });
    let t = (await staff('POST', '/auth/login', undefined, { username: 'mgr', password: 'TempPass1' })).body.token;
    await staff('POST', '/auth/change-password', t, { currentPassword: 'TempPass1', newPassword: 'Manager123' });
    t = (await staff('POST', '/auth/login', undefined, { username: 'mgr', password: 'Manager123' })).body.token;
    expect((await staff('GET', '/portal-accounts', t)).status).toBe(403);
  });
});

describe('portal start-up', () => {
  it('a portal that cannot get its port is reported, and HR keeps working', async () => {
    const { startServer } = await import('../server/start');
    const blocker = (await import('node:net')).createServer().listen(0, '127.0.0.1');
    await new Promise((r) => blocker.once('listening', r));
    const taken = (blocker.address() as AddressInfo).port;
    const running = await startServer({
      dbFile: path.join(dir, 'startup.sqlite'), backupDir: path.join(dir, 'startup-backups'),
      port: 0, portal: { port: taken, host: '127.0.0.1' },
    });
    try {
      expect(running.portalError).toMatch(new RegExp(`Port ${taken} is already in use`));
      expect(running.ctx.portalInfo.enabled).toBe(false);
      expect((await fetch(`${running.url}/api/portal/vacancies`)).status).toBe(200);
    } finally {
      await running.stop();
      blocker.close();
    }
  });
});

describe('dashboard', () => {
  it('counts agree with the records, for every role', async () => {
    const d = (await staff('GET', '/dashboard', admin)).body;
    const applicants = (await staff('GET', '/applicants', admin)).body.length;
    expect(d.totals.applicants).toBe(applicants);
    expect(d.weekly).toHaveLength(12);
    expect(d.weekly.reduce((n: number, w: any) => n + w.applicants, 0)).toBeLessThanOrEqual(applicants);
    expect(d.weekly.at(-1).applicants).toBeGreaterThan(0); // portal profiles created today
    expect(d.qualifications.reduce((n: number, q: any) => n + q.applicants, 0)).toBe(applicants);
    expect(d.qualifications.map((q: any) => q.rank)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(d.applicationStatus.find((s: any) => s.status === 'Shortlisted').count).toBe(d.totals.shortlisted);
    expect(d.perVacancy.map((v: any) => v.vacancyId)).toEqual([vacancyId]);
    expect(d.totals.portalAccounts).toBe((await staff('GET', '/portal-accounts', admin)).body.length);

    const mgr = (await staff('POST', '/auth/login', undefined, { username: 'mgr', password: 'Manager123' })).body.token;
    expect((await staff('GET', '/dashboard', mgr)).status).toBe(200);
  });

  it('buckets applicants into Monday-start weeks', () => {
    const d = ctx.dashboard.stats('2026-10-14'); // a Wednesday
    expect(d.weekly.at(-1)!.weekStart).toBe('2026-10-12');
    expect(d.weekly[0].weekStart).toBe('2026-07-27');
  });
});
