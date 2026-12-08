import { useRef, useState, type FormEvent } from 'react';
import { GENDERS, levelOfRank, type Applicant, type FieldErrors, type PortalAccount, type ProfileSummary } from '../../../shared/types';
import { ApiError } from '../../src/api';
import { ApplicantSections, tabOfFirstError, type ApplicantTab } from '../../src/components/ApplicantSections';
import { Field, useFeedback, useLoad } from '../../src/components/ui';
import { BarChart, ChartCard, StatTile } from '../../src/components/charts';
import { navigate, useRoute } from '../../src/router';
import { api } from '../portalApi';
import { usePortal } from '../session';

const blank = (email: string): Applicant => ({
  firstName: '', surname: '', nationalId: '', gender: '', phone: '', email, dateApplied: '', vacancyId: null,
  qualifications: [], experience: [], skills: [],
});

export function ProfileView() {
  const { account, setAccount } = usePortal();
  const { toast } = useFeedback();
  const next = useRoute().query.get('next');
  const [form, setForm] = useState<Applicant>(() => blank(account!.email));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [tab, setTab] = useState<ApplicantTab>('qualifications');
  const sectionsRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);

  const { data: summary, reload: reloadSummary } = useLoad(
    () => (account!.hasProfile ? api.get<ProfileSummary | null>('/profile/summary') : Promise.resolve(null)), [account!.hasProfile]);
  const { loading, error } = useLoad(async () => {
    const p = await api.get<Applicant | null>('/profile');
    if (p) setForm(p);
    return p;
  }, []);

  const set = <K extends keyof Applicant>(k: K, v: Applicant[K]) => setForm((f) => ({ ...f, [k]: v }));
  const inv = (k: string) => (errors[k] ? 'invalid' : '');

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    const first = !account!.hasProfile;
    try {
      setForm(await api.put<Applicant>('/profile', form));
      setAccount(await api.get<PortalAccount>('/me'));
      reloadSummary();
      if (first && next) {
        toast('Profile saved. You can now apply.');
        navigate(next);
      } else {
        toast(first ? 'Profile saved. You can now apply for any open job.' : 'Profile updated. HR sees these details on your applications.');
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fieldErrors);
        const t = tabOfFirstError(err.fieldErrors);
        if (t) setTab(t);
        toast(err.message, true);
      }
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <p className="muted">Loading…</p>;
  if (error) return <div className="notice bad">{error}</div>;

  const steps = [
    { label: 'Personal details', done: !!(form.firstName && form.surname && form.nationalId && form.gender && form.phone) },
    { label: `Qualifications (${form.qualifications.length})`, done: form.qualifications.length > 0, tab: 'qualifications' as const },
    { label: `Work experience (${form.experience.length})`, done: form.experience.length > 0, tab: 'experience' as const },
    { label: `Skills (${form.skills.length})`, done: form.skills.length > 0, tab: 'skills' as const },
  ];
  /** The progress chips double as shortcuts: they open that tab and scroll to it. */
  const goTo = (t?: ApplicantTab) => {
    if (!t) { document.getElementById('firstName')?.focus(); return; }
    setTab(t);
    sectionsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <form onSubmit={save} noValidate>
      <div className="page-head">
        <div>
          <h1>My profile</h1>
          <p>{account!.hasProfile
            ? 'Keep this up to date: every application you make uses your latest details.'
            : 'Fill this in once. Every job you apply for uses it.'}</p>
        </div>
        <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button>
      </div>

      <div className="steps" aria-label="Profile progress">
        {steps.map((s) => (
          <button type="button" key={s.label} className={s.done ? 'done' : ''} onClick={() => goTo(s.tab)}>{s.done ? '✓ ' : ''}{s.label}</button>
        ))}
      </div>

      {summary && <AtAGlance s={summary} />}

      <div className="card">
        <div className="card-head"><h2>Personal details</h2></div>
        <div className="grid">
          <Field label="First name" required error={errors.firstName} htmlFor="firstName">
            <input id="firstName" className={`input ${inv('firstName')}`} autoComplete="given-name" value={form.firstName} onChange={(e) => set('firstName', e.target.value)} />
          </Field>
          <Field label="Surname" required error={errors.surname} htmlFor="surname">
            <input id="surname" className={`input ${inv('surname')}`} autoComplete="family-name" value={form.surname} onChange={(e) => set('surname', e.target.value)} />
          </Field>
          <Field label="National ID" required error={errors.nationalId} hint="e.g. 63-123456 A 42" htmlFor="nationalId">
            <input id="nationalId" className={`input mono ${inv('nationalId')}`} value={form.nationalId} onChange={(e) => set('nationalId', e.target.value)} />
          </Field>
          <Field label="Gender" required error={errors.gender} htmlFor="gender">
            <select id="gender" className={`input ${inv('gender')}`} value={form.gender} onChange={(e) => set('gender', e.target.value)}>
              <option value="">Select…</option>
              {GENDERS.map((g) => <option key={g}>{g}</option>)}
            </select>
          </Field>
          <Field label="Phone" required error={errors.phone} hint="Digits, optional leading +" htmlFor="phone">
            <input id="phone" className={`input ${inv('phone')}`} inputMode="tel" autoComplete="tel" value={form.phone} onChange={(e) => set('phone', e.target.value)} />
          </Field>
          <Field label="Email" hint="Your sign-in email. Change it under Account." htmlFor="email">
            <input id="email" className="input" value={account!.email} readOnly disabled />
          </Field>
        </div>
      </div>

      <div ref={sectionsRef} style={{ scrollMarginTop: 64 }}>
        <ApplicantSections form={form} setForm={setForm} errors={errors} tab={tab} setTab={setTab} />
      </div>

      <div className="row" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
        <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button>
      </div>
    </form>
  );
}

const yrs = (n: number) => `${n % 1 ? n.toFixed(1) : n}`;

/** The saved profile in numbers, counted the way HR's screening counts it. */
function AtAGlance({ s }: { s: ProfileSummary }) {
  return (
    <>
      <div className="kpis" style={{ marginBottom: 16 }}>
        <StatTile label="Total experience" value={`${yrs(s.totalYears)} yrs`} note="Whole months, current job up to today" />
        <StatTile label="Highest qualification" value={s.highestRank ? levelOfRank(s.highestRank) : 'None yet'} note={s.highestRank ? `Level ${s.highestRank} of 7` : 'Add one under Qualifications'} />
        <StatTile label="Skills listed" value={s.skills} note="Matched to job requirements by name" />
      </div>
      {s.jobs.length > 0 && (
        <ChartCard title="Your experience" subtitle="Years in each job, as saved">
          <BarChart ariaLabel="Years in each job" unit=" years" format={yrs}
            data={s.jobs.map((j) => ({ label: j.jobTitle, value: j.years, detail: `${j.jobTitle}${j.employer ? ` · ${j.employer}` : ''}${j.current ? ' · current' : ''}` }))} />
        </ChartCard>
      )}
    </>
  );
}
