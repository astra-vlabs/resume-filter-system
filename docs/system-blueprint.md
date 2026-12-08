# Resume Filter System — System Blueprint

> A desktop application that automates the screening, scoring and shortlisting of job applicants for the HR Department of Simbisa Brands.
> This blueprint describes **what the system must be and how it is organised**. It contains no code. It is the reference that development, testing and documentation must all agree with.

---

## 1. System Identity

| Item | Definition |
|---|---|
| System name | Resume Filter System |
| System type | Customised, single-organisation desktop information system |
| Platform | VB.NET, Windows Forms, .NET Framework 4.8 |
| Database | Microsoft Access (`ResumeFilterDB.accdb`), with SQL Server Express as the planned upgrade path |
| Client organisation | Simbisa Brands (pan-African quick-service restaurant group, head office in Harare) |
| Primary users | HR Department: HR Administrator, HR Officers, HR Manager |
| Development methodology | Rapid Application Development (RAD) — iterative prototypes reviewed by HR users |
| Project window | June 2026 – October 2026 |

---

## 2. The Problem the System Exists to Solve

> "The manual resume screening process currently employed by Simbisa Brands is inefficient, inconsistent, and incapable of handling large volumes of job applications within acceptable time frames, resulting in delayed recruitment cycles and potential loss of qualified candidates."

What this looks like in practice today:

- Screening one vacancy takes **2 to 4 hours** of an HR administrator's time.
- Criteria are applied **from memory or a printed specification**, so two administrators can reach different decisions about the same candidate.
- **No record** explains why a candidate was rejected.
- Resumes end up in **paper files or an email inbox** and cannot be reused for later vacancies.
- Vacancy requirements are written **informally** inside job adverts, not in a reusable structure.

Every feature in this blueprint must trace back to one of these weaknesses.

---

## 3. Aim and Objectives

**Aim**

> "The aim of this project is to develop a Resume Filter System that automates the screening and shortlisting of job applicants based on predefined qualification, skills, and experience criteria."

**Objectives** — the system should be able to:

1. Capture and store applicant resume data including personal details, qualifications, work experience, and skills into a structured database for retrieval and processing.
2. Filter applicants against vacancy-specific minimum requirements such as degree qualifications, years of experience, and mandatory skills, flagging those who meet the threshold for shortlisting.
3. Rank shortlisted candidates by a calculated suitability score derived from weighted criteria defined by the HR administrator for each job posting.
4. Generate a shortlist report displaying ranked candidates with their match scores, which can be exported or printed for use in interview scheduling.
5. Create, edit, and manage job vacancy profiles including required qualifications, key skills, and minimum experience thresholds.

### Traceability: weakness → objective → feature

| Weakness of manual process | Objective | Feature that answers it |
|---|---|---|
| Time-consuming | 2, 3 | Automated Filter and Score engine |
| Inconsistent decisions | 3, 5 | Vacancy profiles with fixed criteria and HR-defined weights |
| Poor record-keeping | 1 | Structured applicant database with search |
| Limited reporting | 4 | Printable / exportable ranked shortlist report |
| Difficult to audit | 4 | Criteria and weights printed on every report |
| No access control | — (requirement) | Login with three roles |

---

## 4. Guiding Principles

1. **The system recommends; people decide.** HR sets the criteria and weights and reviews the ranked list. The system never hires or rejects on its own authority.
2. **Every decision must be explainable.** A shortlist is only valid if the criteria, weights and component scores that produced it are visible on the report.
3. **Same rules for every applicant.** Once a vacancy is configured, every applicant is measured against it in exactly the same way.
4. **Scores are never stored.** They are recalculated each time screening runs, so they always reflect the current criteria.
5. **Familiar before clever.** Standard Windows conventions so non-technical HR staff need minimal training.
6. **Layers stay separate.** Forms never touch the database directly, so the scoring rules and the database can each change without breaking the rest.

---

## 5. Users and Roles

| Role | Who | Can do | Cannot do |
|---|---|---|---|
| **Administrator** | HR Administrator | Everything: applicants, vacancies, screening, reports, user accounts, backup and restore | — |
| **Officer** | HR Officers | Capture applicants, manage vacancies, run screening, produce reports | Manage users, backup, restore |
| **Manager** | HR Manager | View and print reports | Change any data |

External parties (not system users):

- **Applicant** — source of the resume; data enters the system only through HR staff capturing it.
- **HR Manager (as recipient)** — receives the shortlist report for interview scheduling.

Menu items a role may not use are **disabled**, not hidden, so users understand the system's full shape.

---

## 6. Feature Set

### 6.1 Authentication and Access Control
- Login with username and masked password.
- Passwords stored only as **salted hashes**; plain passwords never saved.
- **Lock-out after three failed attempts** until an Administrator resets the account.
- Inactive accounts cannot log in.
- Default Administrator password must be changed on first login.

### 6.2 Applicant Management
- Capture personal details: first name, surname, national ID, gender, phone, email, date applied, vacancy applied for (optional).
- Capture repeating groups on separate tabs, each as a grid:
  - **Qualifications** — level, field of study, institution, year obtained.
  - **Work experience** — job title, employer, start date, end date (blank = current job).
  - **Skills** — skill name.
- Search, update and delete applicants. Deleting an applicant removes all their qualifications, experience and skills.
- Duplicate check on national ID.
- Confirmation message after each save, showing what was saved.

### 6.3 Vacancy Profile Management
- Create, edit and close vacancies.
- Each vacancy defines:
  - Job title and department
  - **Minimum qualification level** (ranked 1–7)
  - **Minimum years of experience**
  - **Mandatory skills** (must all be held to pass the filter)
  - **Desirable skills** (raise the score but are not required)
  - **Three weights** — qualifications, experience, skills — which **must total 100** before the vacancy can be saved.
- Status: Open or Closed.

### 6.4 Filter and Score Engine (core feature)
The heart of the system. Runs in two stages:

**Stage 1 — Filter (pass / fail).** An applicant is removed if any of these fail:
- Highest qualification rank is below the vacancy minimum.
- Total years of experience are below the vacancy minimum.
- Any mandatory skill is missing (compared without regard to case).

**Stage 2 — Score (eligible applicants only).** Each eligible applicant receives three component scores out of 100, combined by the vacancy's weights. See Section 8 for the exact rules.

**Output:** a ranked grid, highest score first, with counts of applicants **screened, shortlisted and rejected**, and the reason each rejected applicant failed.

If nobody qualifies, the system displays a clear "no candidates qualify" message rather than an empty grid.

### 6.5 Reporting
- **Shortlist report** for one vacancy: vacancy details, criteria and weights used, rank, name, component scores, total score, summary counts, and signature spaces for the preparer and the HR Manager.
- **Applicant list report**, filtered by vacancy or date range.
- Print preview, print, and export to CSV.

### 6.6 Administration
- Create, edit, deactivate user accounts and assign roles.
- Manual backup on demand.
- Restore from a selected backup (current file is copied aside first).
- Error log viewable by the Administrator / IT support.

---

## 7. Key Workflows

### 7.1 End-to-end recruitment flow

```
 HR Manager supplies         HR Administrator            Applicants send
 job specification   ──►     creates Vacancy     ◄──     resumes (email / paper)
                             profile + weights                 │
                                   │                           ▼
                                   │                  HR staff capture
                                   │                  applicant records
                                   ▼                           │
                          Select vacancy ──► Run Filter and Score
                                                    │
                                    ┌───────────────┴───────────────┐
                                    ▼                               ▼
                           Rejected (with reason)         Eligible → scored → ranked
                                                                    │
                                                                    ▼
                                                     Shortlist report printed / exported
                                                                    │
                                                                    ▼
                                                     HR Manager signs, schedules interviews
```

### 7.2 Filter and Score, step by step
1. User selects an open vacancy.
2. System loads the vacancy's criteria and weights.
3. System checks the weights total 100; stops with a message if not.
4. System loads applicant records once.
5. For each applicant: apply the three minimum checks; if any fails, record the reason and move on.
6. For each eligible applicant: calculate qualification, experience and skills scores, then the weighted total.
7. Sort by total score, highest first, and assign rank numbers.
8. Display the grid and summary counts; enable the report button.

---

## 8. Scoring Model

All component scores are on a 0–100 scale.

| Component | Rule |
|---|---|
| **Qualification score** | 70 if the applicant's highest qualification equals the minimum, plus 15 for each level above it, capped at 100 |
| **Experience score** | (applicant's years ÷ (vacancy minimum years + 2)) × 100, capped at 100 |
| **Skills score** | 60 for holding all mandatory skills (every eligible applicant does) + 40 × (desirable skills held ÷ desirable skills listed) |
| **Total score** | (WQ × Qualification + WE × Experience + WS × Skills) ÷ 100, where WQ + WE + WS = 100 |

**Edge rule to enforce:** if a vacancy lists no desirable skills, the skills score is 100 for every eligible applicant (avoids division by zero).

### Reference case (used as the acceptance benchmark)

Vacancy: **Shift Supervisor** — minimum Diploma (rank 4), minimum 2 years, mandatory skills Team leadership, Cash handling, Customer service; desirable MS Excel, Inventory management; weights 30 / 40 / 30.

| Applicant | Outcome | Expected total |
|---|---|---|
| A2 Rudo Chikwanha | Shortlisted, rank 1 | 95.5 |
| A1 Tendai Moyo | Shortlisted, rank 2 | 75.0 |
| A6 Chiedza Mutasa | Shortlisted, rank 3 | 63.5 |
| A3 Farai Ndlovu | Rejected — below minimum experience | — |
| A4 Tapiwa Sibanda | Rejected — below minimum qualification | — |
| A5 Nyasha Dube | Rejected — Cash handling missing | — |

The finished system is not correct until it reproduces this table exactly.

---

## 9. Architecture

### 9.1 Logical architecture — three layers

```
┌──────────────────────────────────────────────────────────────┐
│  PRESENTATION LAYER  (Windows Forms)                          │
│  Login · Main Menu · Applicant · Vacancy · Screening ·        │
│  Reports · User Admin · Backup/Restore                        │
└───────────────────────────┬──────────────────────────────────┘
                            │ calls only downward
┌───────────────────────────▼──────────────────────────────────┐
│  BUSINESS LOGIC LAYER  (classes)                              │
│  Authentication · Validation · Applicant · Vacancy ·          │
│  ScoringEngine · ScoredCandidate · ReportGenerator            │
└───────────────────────────┬──────────────────────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────────┐
│  DATA ACCESS LAYER  (one database class)                      │
│  Opens connection · runs parameterised commands only          │
└───────────────────────────┬──────────────────────────────────┘
                            │
                    ┌───────▼────────┐
                    │ ResumeFilterDB │  Access now → SQL Server Express later
                    └────────────────┘
```

**Rules of the architecture**
- Dependencies point **downward only**. No form ever opens a database connection.
- **One class** talks to the database. Moving from Access to SQL Server Express changes only this class.
- **The scoring rules live in one place** (the scoring engine). Changing a rule never requires editing a form.
- The report generator formats scored results; it never recalculates them.

### 9.2 Main components and responsibilities

| Component | Responsibility |
|---|---|
| Database class | Single gateway to the database; all queries parameterised |
| Authentication | Check credentials against salted hashes; enforce lock-out and roles |
| Validation | Presence, format, range, list and consistency checks before any save |
| Applicant | Applicant record with its qualifications, experience and skills |
| Vacancy | Criteria, skill lists, weights, status |
| Scoring engine | Minimum-requirement filter, component scores, weighted total, ranking |
| Scored candidate | One result row: applicant, component scores, total, rank or rejection reason |
| Report generator | Shortlist and applicant list layout, print preview, CSV export |

### 9.3 Physical and network architecture

```
   HR Workstation 1 ─┐
   HR Workstation 2 ─┼── Ethernet switch ── Database host (shared folder: ResumeFilterDB)
   HR Workstation n ─┘          │                     │
                          Network printer       Scheduled copy ──► External drive / cloud
```

- Application installed on each HR workstation.
- Database file in a restricted shared folder on one host.
- Single-computer deployment is also supported (local database file).
- A UPS is recommended given power interruptions in Harare.

### 9.4 Data flow summary

| Process | Input | Output | Data store used |
|---|---|---|---|
| 1.0 Authenticate Users | Username, password | Access granted / denied | D1 Users |
| 2.0 Manage Applicant Data | Applicant, qualification, experience, skill details | New / updated / deleted records | D2 Applicant Records |
| 3.0 Manage Vacancy Profiles | Criteria and weights | New / updated / closed vacancy | D3 Vacancy Profiles |
| 4.0 Filter and Score Applicants | Selected vacancy, applicants, criteria, weights | Ranked list of scored candidates | D2, D3 |
| 5.0 Generate Shortlist Report | Ranked list | Printable / exportable report | — |

---

## 10. Data Blueprint

Six tables, in third normal form.

```
 tblUsers            tblVacancies 1 ──────< tblApplicants >──── (VacancyID optional)
 (stand-alone)                                   │
                                   ┌─────────────┼─────────────┐
                                   ▼             ▼             ▼
                          tblQualifications  tblExperience  tblSkills
                              (many)            (many)        (many)
```

| Table | Holds | Key points |
|---|---|---|
| **tblUsers** | Login accounts | Username unique; PasswordHash + Salt; Role (Administrator / Officer / Manager); IsActive |
| **tblVacancies** | Vacancy criteria | MinQualRank 1–7; MinYears ≥ 0; mandatory and desirable skills as semicolon-separated text; three weights totalling 100; Status Open/Closed |
| **tblApplicants** | Personal details | NationalID required and unique; optional link to a vacancy |
| **tblQualifications** | Qualifications per applicant | LevelRank 1–7 derived from QualLevel; year not after current year |
| **tblExperience** | Work history per applicant | End date blank for current job; not before start date |
| **tblSkills** | Skills per applicant | Compared without regard to case |

**Design decisions**
- Child tables delete with their applicant (cascade).
- Vacancy skill lists stored as text because they are always read and edited as a whole.
- Scores are **calculated, not stored**.
- Qualification levels are ranked so "at least a Diploma" becomes a simple numeric comparison.

---

## 11. Non-Functional Requirements

| Quality | Target | Why |
|---|---|---|
| **Performance** | Filter and rank at least 500 applicants in under 5 seconds | Replaces hours of manual screening |
| **Usability** | Standard Windows Forms; minimal training | HR staff are not IT specialists |
| **Reliability** | Automated daily backups; tested restores | Once paper files go, the database is the only copy |
| **Security** | Authenticated access only; role-based menus; hashed passwords; parameterised SQL | Applicant records contain personal data |
| **Maintainability** | Modular, documented code in layers | Scoring rules will change over time |
| **Compatibility** | Windows 10 or later, no special hardware | Matches existing workstations |

---

## 12. Security and Data Protection

- **Access:** three roles; lock-out after three failures; disabled menus for unauthorised functions.
- **Passwords:** salted hash only.
- **Database:** stored in a folder only HR staff can open.
- **Validation rules:**

| Field | Check |
|---|---|
| Required fields | Presence — "<Field> is required." |
| National ID | Zimbabwean format (e.g. 63-123456 A 42) and unique |
| Phone | Digits, optional leading +, 9–15 characters |
| Email | One @ and a domain containing a dot |
| Years, weights | Numeric, ≥ 0; each weight 0–100; weights total 100 |
| Year obtained | 1950 to current year |
| End date | Not before start date |
| Qualification level, gender, role | Chosen from drop-down only |

- **Errors:** every database and file operation guarded; users see plain-language messages; technical details go to an error log (date, time, user, routine); the program never closes on error.
- **Data protection:** applicant data used for recruitment only; records for closed vacancies reviewed and removed in line with the organisation's retention policy and Zimbabwe's Cyber and Data Protection Act.

---

## 13. Backup and Recovery

| Item | Rule |
|---|---|
| Daily backup | Automatic scheduled copy, dated file name |
| Weekly backup | Copy to external drive or cloud storage |
| Manual backup | From the Administration menu before major changes |
| Retention | Last 14 daily and 8 weekly copies |
| Restore | Administrator selects a backup and confirms; current file copied aside first |
| Assurance | A restore is tested once each quarter |

---

## 14. Interface Blueprint

| Screen | Purpose | Essential elements |
|---|---|---|
| Login | Gate to the system | Username, masked password, Login, Exit |
| Main menu | Navigation | File · Applicants · Vacancies · Screening · Reports · Administration · Help (role-disabled items) |
| Applicant form | Capture and edit applicants | Personal details at top; tabs with grids for Qualifications, Experience, Skills; Save / Update / Delete / Search |
| Vacancy form | Define criteria | Title, department, min qualification, min years, mandatory and desirable skills, three weights with live total |
| Screening form | Run and view results | Vacancy selector, criteria summary, Filter and Score button, ranked grid, screened/shortlisted/rejected counts, Print Report |
| Shortlist report | Formal output | Vacancy, criteria, weights, ranked table, counts, signature lines |
| Applicant list report | Record overview | Filter by vacancy or date range |

Interface conventions: mandatory fields marked; error messages beside the field concerned; every delete asks for confirmation.

---

## 15. Testing Blueprint

**Strategy:** unit and white-box tests for validation and scoring; integration tests for form-to-database paths; black-box system tests against requirements; performance test with 500 generated records; user acceptance testing with HR staff.

**Test cases (T01–T21)**

| Area | Tests |
|---|---|
| Login and access | T01 valid login · T02 wrong password · T03 lock-out after three failures · T04 Manager sees Reports only |
| Applicant capture and validation | T05 valid save · T06 empty surname · T07 invalid email · T08 duplicate national ID · T09 year 2035 |
| Vacancy | T10 weights not totalling 100 · T11 valid vacancy |
| Filtering | T12 A3 rejected (experience) · T13 A4 rejected (qualification) · T14 A5 rejected (skill) |
| Scoring and ranking | T15 scores 75.0 / 95.5 / 63.5 · T16 order A2, A1, A6 · T17 no qualifiers message |
| Reporting | T18 report shows criteria, weights, ranks, scores |
| Maintenance | T19 update and cascade delete |
| Performance | T20 500 applicants under 5 seconds |
| Backup | T21 backup then restore |

**Acceptance:** HR users capture an applicant, create a weighted vacancy, run Filter and Score and print the report without help; the HR Manager signs the acceptance form.

---

## 16. Deployment and Rollout

1. **Install** via a package that places the application on each workstation, installs the .NET Framework and Access Database Engine if missing, and copies the blank database to the shared folder.
2. **Train** (September 2026) by role:

| Session | Topic | Duration | Who |
|---|---|---|---|
| 1 | Overview, login, menus | 1 hour | All HR staff |
| 2 | Capturing applicants and vacancies | 2 hours | Administrator, Officers |
| 3 | Filter and Score, reports, reading scores | 2 hours | Administrator, Officers, Manager |
| 4 | Users, backup, restore | 1 hour | Administrator, IT support |
| 5 | Supported practice on a real vacancy | Half day | Administrator, Officers |

3. **Load** applicant records still needed from the manual files.
4. **Convert by parallel running on one real vacancy:** screen it manually and with the system, compare shortlists, investigate differences. Stop manual screening once the HR Manager is satisfied.

---

## 17. Maintenance Plan

- **Approach:** scheduled maintenance, with corrective fixes made as soon as faults are reported.
- **Monthly:** compact the database, review the error log, confirm backups exist.
- **Quarterly:** test a restore; review requested changes.
- **Every change:** re-run test cases T01–T21 (regression); update the data dictionary and user manual; record faults in a fault log.
- Maintenance types covered: corrective, adaptive (new Windows version, SQL Server move), perfective (new criteria), preventive (code and database tidying).

---

## 18. Scope Boundaries

**In scope**
- Manual capture of resume data by HR staff
- Vacancy profiles with criteria and weights
- Automated filtering, scoring and ranking
- Shortlist and applicant list reports
- Role-based login, backup and restore

**Out of scope (future developments)**
- Automatic reading of PDF and Word resumes
- Keyword matching on free resume text (note: Section 1.1 mentions "keyword relevance"; in this version relevance is measured through the structured skills list only)
- Online application form for applicants
- SQL Server Express migration for more simultaneous users
- Email notification to shortlisted candidates
- Recruitment trend reporting (time to hire, applicants per vacancy)
- Saving past screening results so earlier shortlists can be reopened
- Standardised skills catalogue to prevent spelling differences
- In-program backup scheduling (currently done through the operating system)

---

## 19. Definition of Done

The Resume Filter System is complete when:

- [ ] All five objectives are delivered by the features mapped in Section 3.
- [ ] The reference case in Section 8 reproduces exactly (95.5 / 75.0 / 63.5; three rejections with correct reasons).
- [ ] 500 applicants screen in under five seconds.
- [ ] All test cases T01–T21 pass, with actual results and screenshots recorded.
- [ ] Every shortlist report shows the criteria and weights used.
- [ ] No function is reachable without a valid login, and each role sees only its permitted menus.
- [ ] Backup and restore have been demonstrated.
- [ ] HR users complete the acceptance tasks unaided and the HR Manager signs off.
- [ ] The parallel run produces a shortlist the HR Manager accepts.
