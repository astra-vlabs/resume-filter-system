// Integration tests through the HTTP API against a throwaway database (blueprint §15).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp, createContext, type AppContext } from '../server/app';
import { REFERENCE_APPLICANTS, SHIFT_SUPERVISOR } from '../server/scripts/referenceData';

let dir: string;
let ctx: AppContext;
let server: Server;
let base: string;

async function call(method: string, url: string, token?: string, body?: unknown) {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = text;
  try { json = JSON.parse(text); } catch { /* CSV */ }
  return { status: res.status, body: json };
}

async function login(username: string, password: string) {
  const r = await call('POST', '/api/auth/login', undefined, { username, password });
  return r.body.token as string;
}

let admin: string;
let vacancyId: number;

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfs-'));
  process.env.RFS_LOG_DIR = path.join(dir, 'logs');
  ctx = createContext(path.join(dir, 'test.sqlite'), path.join(dir, 'backups'));
  server = createApp(ctx).listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const t = await login('admin', 'admin123');
  await call('POST', '/api/auth/change-password', t, { currentPassword: 'admin123', newPassword: 'StrongPass1' });
  admin = await login('admin', 'StrongPass1');
});

afterAll(() => {
  server?.close();
  ctx?.db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('login and access', () => {
  it('forces the default admin to change password before anything else', async () => {
    await call('POST', '/api/users', admin, { username: 'fresh', fullName: 'Fresh User', role: 'Officer', isActive: true, password: 'TempPass1' });
    const t = await login('fresh', 'TempPass1');
    expect((await call('GET', '/api/vacancies', t)).status).toBe(403);
  });

  it('T01/T02: accepts valid credentials and rejects a wrong password', async () => {
    expect(admin).toMatch(/^[0-9a-f]{64}$/);
    const r = await call('POST', '/api/auth/login', undefined, { username: 'admin', password: 'nope' });
    expect(r.status).toBe(401);
    await login('admin', 'StrongPass1'); // resets the failure counter
  });

  it('T03: locks the account after three failures until an Administrator resets it', async () => {
    const created = await call('POST', '/api/users', admin, { username: 'officer1', fullName: 'Officer One', role: 'Officer', isActive: true, password: 'TempPass1' });
    for (let i = 0; i < 3; i++) await call('POST', '/api/auth/login', undefined, { username: 'officer1', password: 'wrong' });
    const locked = await call('POST', '/api/auth/login', undefined, { username: 'officer1', password: 'TempPass1' });
    expect(locked.status).toBe(403);
    expect(locked.body.message).toMatch(/locked/);

    await call('POST', `/api/users/${created.body.userId}/reset-password`, admin, { password: 'ResetPass1' });
    expect(await login('officer1', 'ResetPass1')).toBeTruthy();
  });

  it('T04: a Manager can read reports but not change data or reach admin', async () => {
    await call('POST', '/api/users', admin, { username: 'manager1', fullName: 'HR Manager', role: 'Manager', isActive: true, password: 'TempPass1' });
    const t0 = await login('manager1', 'TempPass1');
    await call('POST', '/api/auth/change-password', t0, { currentPassword: 'TempPass1', newPassword: 'ManagerPass1' });
    const t = await login('manager1', 'ManagerPass1');
    expect((await call('GET', '/api/reports/applicants', t)).status).toBe(200);
    expect((await call('POST', '/api/vacancies', t, SHIFT_SUPERVISOR)).status).toBe(403);
    expect((await call('GET', '/api/applicants', t)).status).toBe(403);
    expect((await call('GET', '/api/users', t)).status).toBe(403);
  });

  it('inactive accounts cannot log in', async () => {
    const u = await call('POST', '/api/users', admin, { username: 'gone', fullName: 'Gone', role: 'Officer', isActive: false, password: 'TempPass1' });
    expect(u.status).toBe(201);
    const r = await call('POST', '/api/auth/login', undefined, { username: 'gone', password: 'TempPass1' });
    expect(r.status).toBe(403);
  });
});

describe('vacancies', () => {
  it('T10: rejects weights that do not total 100', async () => {
    const r = await call('POST', '/api/vacancies', admin, { ...SHIFT_SUPERVISOR, weightSkills: 20 });
    expect(r.status).toBe(400);
    expect(r.body.fieldErrors.weights).toMatch(/total 90/);
  });

  it('T11: saves a valid vacancy', async () => {
    const r = await call('POST', '/api/vacancies', admin, SHIFT_SUPERVISOR);
    expect(r.status).toBe(201);
    vacancyId = r.body.vacancyId;
    expect(r.body.mandatorySkills).toEqual(SHIFT_SUPERVISOR.mandatorySkills);
  });
});

describe('applicants', () => {
  const valid = () => ({ ...REFERENCE_APPLICANTS[0], vacancyId });

  it('T05: saves a valid applicant with child rows', async () => {
    for (const { code: _c, ...a } of REFERENCE_APPLICANTS) {
      const r = await call('POST', '/api/applicants', admin, { ...a, vacancyId });
      expect(r.status).toBe(201);
    }
  });

  it('T06/T07/T09: reports field errors', async () => {
    const bad = { ...valid(), nationalId: '11-111111 A 11', surname: '', email: 'not-an-email', qualifications: [{ ...valid().qualifications[0], yearObtained: 2035 }] };
    const r = await call('POST', '/api/applicants', admin, bad);
    expect(r.status).toBe(400);
    expect(r.body.fieldErrors).toMatchObject({
      surname: 'Surname is required.',
      email: expect.stringMatching(/@/),
      'qualifications.0.yearObtained': expect.stringMatching(/1950/),
    });
  });

  it('T08: rejects a duplicate national ID', async () => {
    const r = await call('POST', '/api/applicants', admin, { ...valid(), nationalId: '63123456a42' });
    expect(r.status).toBe(400);
    expect(r.body.fieldErrors.nationalId).toMatch(/already recorded/);
  });
});

describe('screening and reports', () => {
  it('T12–T16: reproduces the reference case through the API', async () => {
    const r = await call('POST', `/api/screening/${vacancyId}`, admin, { onlyLinked: true });
    expect(r.status).toBe(200);
    const ranked = r.body.candidates.filter((c: any) => c.eligible).map((c: any) => [c.name, c.totalScore]);
    expect(ranked).toEqual([['Rudo Chikwanha', 95.5], ['Tendai Moyo', 75], ['Chiedza Mutasa', 63.5]]);
    expect([r.body.screened, r.body.shortlisted, r.body.rejected]).toEqual([6, 3, 3]);
  });

  it('T18: the shortlist report carries criteria and weights, and exports CSV', async () => {
    const json = await call('GET', `/api/reports/shortlist/${vacancyId}?onlyLinked=true`, admin);
    expect(json.body.vacancy).toMatchObject({ weightQual: 30, weightExp: 40, weightSkills: 30, minQualRank: 4 });
    const csv = await call('GET', `/api/reports/shortlist/${vacancyId}?onlyLinked=true&format=csv`, admin);
    expect(csv.body).toContain('30 / 40 / 30');
    expect(csv.body).toContain('Rudo Chikwanha');
  });
});

describe('maintenance and backup', () => {
  it('T19: updates an applicant, then deletes with cascade', async () => {
    const [a] = (await call('GET', '/api/applicants?search=Moyo', admin)).body;
    const full = (await call('GET', `/api/applicants/${a.applicantId}`, admin)).body;
    const upd = await call('PUT', `/api/applicants/${a.applicantId}`, admin, { ...full, phone: '+263779999999' });
    expect(upd.body.phone).toBe('+263779999999');

    expect((await call('DELETE', `/api/applicants/${a.applicantId}`, admin)).status).toBe(200);
    const orphans = ctx.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM tblSkills WHERE ApplicantID = ?', [a.applicantId])!.n;
    expect(orphans).toBe(0);
  });

  it('T21: backs up, then restores', async () => {
    const backup = (await call('POST', '/api/backups', admin)).body;
    const before = (await call('GET', '/api/applicants', admin)).body.length;
    const [victim] = (await call('GET', '/api/applicants', admin)).body;
    await call('DELETE', `/api/applicants/${victim.applicantId}`, admin);

    const r = await call('POST', '/api/backups/restore', admin, { name: backup.name });
    expect(r.status).toBe(200);
    expect((await call('GET', '/api/applicants', admin)).body.length).toBe(before);
    expect((await call('GET', '/api/backups', admin)).body.some((b: any) => b.kind === 'pre-restore')).toBe(true);
  });

  it('refuses to restore a name outside the backup list', async () => {
    const r = await call('POST', '/api/backups/restore', admin, { name: '../test.sqlite' });
    expect(r.status).toBe(404);
  });
});
