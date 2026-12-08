// Loads the blueprint §8 reference case (Shift Supervisor + applicants A1–A6) into the database.
// Usage: npm run seed            (skips records that already exist)
//        npm run seed -- --demo  (also adds 500 generated applicants for the performance test)

import path from 'node:path';
import { createContext } from '../app';
import { QUALIFICATION_LEVELS } from '../../shared/types';
import { REFERENCE_APPLICANTS, SHIFT_SUPERVISOR } from './referenceData';

const ctx = createContext(path.resolve(process.env.RFS_DB ?? 'data/ResumeFilterDB.sqlite'), path.resolve(process.env.RFS_BACKUP_DIR ?? 'backups'));

const existing = ctx.vacancies.list().find((v) => v.jobTitle === SHIFT_SUPERVISOR.jobTitle);
const vacancy = existing ?? ctx.vacancies.save(SHIFT_SUPERVISOR);
console.log(`${existing ? 'Found' : 'Created'} vacancy: ${vacancy.jobTitle} (#${vacancy.vacancyId})`);

for (const { code, ...a } of REFERENCE_APPLICANTS) {
  if (ctx.applicants.list({ search: a.nationalId }).length) { console.log(`  ${code} ${a.firstName} ${a.surname}: already present`); continue; }
  ctx.applicants.save({ ...a, vacancyId: vacancy.vacancyId! });
  console.log(`  ${code} ${a.firstName} ${a.surname}: added`);
}

if (process.argv.includes('--demo')) {
  const first = ['Tatenda', 'Kudzai', 'Rutendo', 'Tafadzwa', 'Nyarai', 'Simba', 'Tsitsi', 'Blessing', 'Fadzai', 'Takudzwa'];
  const last = ['Moyo', 'Ncube', 'Mpofu', 'Gumbo', 'Chirwa', 'Mlambo', 'Zhou', 'Banda', 'Mhlanga', 'Shumba'];
  const pool = ['Team leadership', 'Cash handling', 'Customer service', 'MS Excel', 'Inventory management', 'Food safety', 'Stock control'];
  // Spread over the last 20 weeks (busier recently) and weighted toward mid-level qualifications, so the dashboard looks like real use.
  const LEVEL_MIX = [1, 2, 2, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 6, 7];
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
  let added = 0;
  for (let i = 0; i < 500; i++) {
    const nationalId = `${String(10 + (i % 80)).padStart(2, '0')}-${String(900000 + i)} Z ${String(i % 100).padStart(2, '0')}`;
    if (ctx.applicants.list({ search: nationalId }).length) continue;
    const startYear = 2010 + (i % 14);
    ctx.applicants.save({
      firstName: first[i % first.length], surname: `${last[(i * 7) % last.length]}`, nationalId, gender: i % 29 === 0 ? 'Other' : i % 2 ? 'Female' : 'Male',
      phone: `+26377${String(1000000 + i)}`, email: `applicant${i}@example.com`, dateApplied: daysAgo(Math.floor(140 * (((i * 53) % 140) / 140) ** 1.4 + (i % 9 === 0 ? 3 : 0))), vacancyId: null,
      qualifications: [{ qualLevel: QUALIFICATION_LEVELS[LEVEL_MIX[i % LEVEL_MIX.length] - 1].level, fieldOfStudy: 'General', institution: 'Generated', yearObtained: startYear - 1 }],
      experience: [{ jobTitle: 'Crew Member', employer: 'Generated', startDate: `${startYear}-01-01`, endDate: `${startYear + (i % 5)}-06-01` }],
      skills: pool.filter((_, k) => (i >> k) & 1 || k < 2),
    });
    added++;
  }
  console.log(`Generated ${added} demo applicants.`);
}

ctx.db.close();
