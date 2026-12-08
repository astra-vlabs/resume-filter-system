// The blueprint's six tables in third normal form (§10), plus two for the applicant self-service portal
// (tblApplicantAccounts, tblApplications). Scores are calculated, never stored.
// Vacancy skill lists are semicolon-separated text because they are always read and edited as a whole.
// Every statement is CREATE ... IF NOT EXISTS, so opening an older database adds the portal tables.

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS tblUsers (
  UserID             INTEGER PRIMARY KEY AUTOINCREMENT,
  Username           TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  FullName           TEXT    NOT NULL,
  PasswordHash       TEXT    NOT NULL,
  Salt               TEXT    NOT NULL,
  Role               TEXT    NOT NULL CHECK (Role IN ('Administrator', 'Officer', 'Manager')),
  IsActive           INTEGER NOT NULL DEFAULT 1,
  IsLocked           INTEGER NOT NULL DEFAULT 0,
  FailedAttempts     INTEGER NOT NULL DEFAULT 0,
  MustChangePassword INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tblVacancies (
  VacancyID       INTEGER PRIMARY KEY AUTOINCREMENT,
  JobTitle        TEXT    NOT NULL,
  Department      TEXT    NOT NULL,
  MinQualRank     INTEGER NOT NULL CHECK (MinQualRank BETWEEN 1 AND 7),
  MinYears        REAL    NOT NULL CHECK (MinYears >= 0),
  MandatorySkills TEXT    NOT NULL DEFAULT '',
  DesirableSkills TEXT    NOT NULL DEFAULT '',
  WeightQual      INTEGER NOT NULL CHECK (WeightQual BETWEEN 0 AND 100),
  WeightExp       INTEGER NOT NULL CHECK (WeightExp BETWEEN 0 AND 100),
  WeightSkills    INTEGER NOT NULL CHECK (WeightSkills BETWEEN 0 AND 100),
  Status          TEXT    NOT NULL DEFAULT 'Open' CHECK (Status IN ('Open', 'Closed')),
  CHECK (WeightQual + WeightExp + WeightSkills = 100)
);

CREATE TABLE IF NOT EXISTS tblApplicants (
  ApplicantID INTEGER PRIMARY KEY AUTOINCREMENT,
  FirstName   TEXT NOT NULL,
  Surname     TEXT NOT NULL,
  NationalID  TEXT NOT NULL UNIQUE COLLATE NOCASE,
  Gender      TEXT NOT NULL,
  Phone       TEXT NOT NULL DEFAULT '',
  Email       TEXT NOT NULL DEFAULT '',
  DateApplied TEXT NOT NULL,
  VacancyID   INTEGER REFERENCES tblVacancies (VacancyID) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS tblQualifications (
  QualificationID INTEGER PRIMARY KEY AUTOINCREMENT,
  ApplicantID     INTEGER NOT NULL REFERENCES tblApplicants (ApplicantID) ON DELETE CASCADE,
  QualLevel       TEXT    NOT NULL,
  LevelRank       INTEGER NOT NULL CHECK (LevelRank BETWEEN 1 AND 7),
  FieldOfStudy    TEXT    NOT NULL DEFAULT '',
  Institution     TEXT    NOT NULL DEFAULT '',
  YearObtained    INTEGER
);

CREATE TABLE IF NOT EXISTS tblExperience (
  ExperienceID INTEGER PRIMARY KEY AUTOINCREMENT,
  ApplicantID  INTEGER NOT NULL REFERENCES tblApplicants (ApplicantID) ON DELETE CASCADE,
  JobTitle     TEXT NOT NULL,
  Employer     TEXT NOT NULL DEFAULT '',
  StartDate    TEXT NOT NULL,
  EndDate      TEXT,
  CHECK (EndDate IS NULL OR EndDate >= StartDate)
);

CREATE TABLE IF NOT EXISTS tblSkills (
  SkillID     INTEGER PRIMARY KEY AUTOINCREMENT,
  ApplicantID INTEGER NOT NULL REFERENCES tblApplicants (ApplicantID) ON DELETE CASCADE,
  SkillName   TEXT    NOT NULL
);

-- Applicant self-service portal. An account exists before its profile (tblApplicants row) is filled in,
-- so ApplicantID is nullable. Deleting the applicant deletes their login and applications.
CREATE TABLE IF NOT EXISTS tblApplicantAccounts (
  AccountID          INTEGER PRIMARY KEY AUTOINCREMENT,
  Email              TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  PasswordHash       TEXT    NOT NULL,
  Salt               TEXT    NOT NULL,
  ApplicantID        INTEGER UNIQUE REFERENCES tblApplicants (ApplicantID) ON DELETE CASCADE,
  CreatedAt          TEXT    NOT NULL,
  LastLoginAt        TEXT,
  IsActive           INTEGER NOT NULL DEFAULT 1,
  FailedAttempts     INTEGER NOT NULL DEFAULT 0,
  LockedUntil        TEXT,
  MustChangePassword INTEGER NOT NULL DEFAULT 0
);

-- One row per applicant per vacancy they applied for through the portal (or HR added on their behalf).
CREATE TABLE IF NOT EXISTS tblApplications (
  ApplicationID INTEGER PRIMARY KEY AUTOINCREMENT,
  ApplicantID   INTEGER NOT NULL REFERENCES tblApplicants (ApplicantID) ON DELETE CASCADE,
  VacancyID     INTEGER NOT NULL REFERENCES tblVacancies (VacancyID) ON DELETE CASCADE,
  AppliedAt     TEXT    NOT NULL,
  Status        TEXT    NOT NULL DEFAULT 'Submitted' CHECK (Status IN ('Submitted', 'Shortlisted', 'Unsuccessful', 'Withdrawn')),
  UNIQUE (ApplicantID, VacancyID)
);

CREATE INDEX IF NOT EXISTS ixApplicationVacancy ON tblApplications (VacancyID);
CREATE INDEX IF NOT EXISTS ixQualApplicant  ON tblQualifications (ApplicantID);
CREATE INDEX IF NOT EXISTS ixExpApplicant   ON tblExperience (ApplicantID);
CREATE INDEX IF NOT EXISTS ixSkillApplicant ON tblSkills (ApplicantID);
`;
