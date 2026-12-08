// The blueprint §8 reference case. The blueprint gives only the expected outcomes, so these applicant
// records were reconstructed to reproduce them exactly: A2 95.5, A1 75.0, A6 63.5; A3, A4, A5 rejected.
// Past jobs have fixed end dates so the results do not drift with today's date (A2's current job
// already caps the experience score at 100).

import type { Applicant, Vacancy } from '../../shared/types';

export const SHIFT_SUPERVISOR: Vacancy = {
  jobTitle: 'Shift Supervisor',
  department: 'Operations',
  minQualRank: 4,
  minYears: 2,
  mandatorySkills: ['Team leadership', 'Cash handling', 'Customer service'],
  desirableSkills: ['MS Excel', 'Inventory management'],
  weightQual: 30,
  weightExp: 40,
  weightSkills: 30,
  status: 'Open',
};

const CORE = ['Team leadership', 'Cash handling', 'Customer service'];

type Seed = Omit<Applicant, 'vacancyId'> & { code: string };

export const REFERENCE_APPLICANTS: Seed[] = [
  {
    code: 'A1', firstName: 'Tendai', surname: 'Moyo', nationalId: '63-123456 A 42', gender: 'Male',
    phone: '+263771234561', email: 'tendai.moyo@example.com', dateApplied: '2026-06-02',
    qualifications: [{ qualLevel: 'Diploma', fieldOfStudy: 'Hospitality Management', institution: 'Harare Polytechnic', yearObtained: 2018 }],
    experience: [{ jobTitle: 'Crew Leader', employer: 'Chicken Inn', startDate: '2019-03-01', endDate: '2022-03-01' }],
    skills: [...CORE, 'MS Excel'],
  },
  {
    code: 'A2', firstName: 'Rudo', surname: 'Chikwanha', nationalId: '08-234567 B 15', gender: 'Female',
    phone: '+263772345672', email: 'rudo.chikwanha@example.com', dateApplied: '2026-06-03',
    qualifications: [
      { qualLevel: 'Diploma', fieldOfStudy: 'Business Studies', institution: 'Harare Polytechnic', yearObtained: 2014 },
      { qualLevel: "Bachelor's Degree", fieldOfStudy: 'Business Management', institution: 'University of Zimbabwe', yearObtained: 2017 },
    ],
    experience: [
      { jobTitle: 'Assistant Supervisor', employer: 'Pizza Inn', startDate: '2018-01-01', endDate: '2021-01-01' },
      { jobTitle: 'Shift Supervisor', employer: 'Bakers Inn', startDate: '2021-02-01', endDate: null },
    ],
    skills: [...CORE, 'MS Excel', 'Inventory management'],
  },
  {
    code: 'A3', firstName: 'Farai', surname: 'Ndlovu', nationalId: '29-345678 C 07', gender: 'Male',
    phone: '+263773456783', email: 'farai.ndlovu@example.com', dateApplied: '2026-06-04',
    qualifications: [{ qualLevel: "Bachelor's Degree", fieldOfStudy: 'Marketing', institution: 'NUST', yearObtained: 2023 }],
    experience: [{ jobTitle: 'Cashier', employer: 'Creamy Inn', startDate: '2023-06-01', endDate: '2024-06-01' }],
    skills: [...CORE, 'MS Excel', 'Inventory management'],
  },
  {
    code: 'A4', firstName: 'Tapiwa', surname: 'Sibanda', nationalId: '42-456789 D 33', gender: 'Female',
    phone: '+263774567894', email: 'tapiwa.sibanda@example.com', dateApplied: '2026-06-05',
    qualifications: [{ qualLevel: 'Certificate', fieldOfStudy: 'Food Preparation', institution: 'Westgate Training Centre', yearObtained: 2016 }],
    experience: [{ jobTitle: 'Team Member', employer: 'Nando’s', startDate: '2016-05-01', endDate: '2021-05-01' }],
    skills: [...CORE, 'Inventory management'],
  },
  {
    code: 'A5', firstName: 'Nyasha', surname: 'Dube', nationalId: '58-567890 E 21', gender: 'Female',
    phone: '+263775678905', email: 'nyasha.dube@example.com', dateApplied: '2026-06-06',
    qualifications: [{ qualLevel: 'Diploma', fieldOfStudy: 'Retail Management', institution: 'Bulawayo Polytechnic', yearObtained: 2017 }],
    experience: [{ jobTitle: 'Floor Supervisor', employer: 'TM Pick n Pay', startDate: '2018-01-01', endDate: '2022-01-01' }],
    skills: ['Team leadership', 'Customer service', 'MS Excel'],
  },
  {
    code: 'A6', firstName: 'Chiedza', surname: 'Mutasa', nationalId: '75-678901 F 64', gender: 'Female',
    phone: '+263776789016', email: 'chiedza.mutasa@example.com', dateApplied: '2026-06-07',
    qualifications: [{ qualLevel: "Bachelor's Degree", fieldOfStudy: 'Psychology', institution: 'Midlands State University', yearObtained: 2020 }],
    experience: [{ jobTitle: 'Restaurant Host', employer: 'Steers', startDate: '2021-01-01', endDate: '2023-01-01' }],
    skills: [...CORE],
  },
];
