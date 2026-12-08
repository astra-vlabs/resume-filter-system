import { useState, type FormEvent } from 'react';
import { GENDERS, type Applicant, type FieldErrors, type Vacancy } from '../../../shared/types';
import { api, ApiError } from '../api';
import { Field, today, useFeedback, useLoad } from '../components/ui';
import { ApplicantSections, tabOfFirstError, type ApplicantTab } from '../components/ApplicantSections';
import { PortalCard } from '../components/PortalCard';
import { navigate } from '../router';

const blankApplicant = (): Applicant => ({
  firstName: '', surname: '', nationalId: '', gender: '', phone: '', email: '', dateApplied: today(), vacancyId: null,
  qualifications: [], experience: [], skills: [],
});

export function ApplicantFormView({ id }: { id?: number }) {
  const { confirm, toast } = useFeedback();
  const [form, setForm] = useState<Applicant>(blankApplicant);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [tab, setTab] = useState<ApplicantTab>('qualifications');
  const [busy, setBusy] = useState(false);

  const { data: vacancies } = useLoad(() => api.get<Vacancy[]>('/vacancies'), []);
  const { error: loadError, loading } = useLoad(async () => {
    if (!id) return null;
    const a = await api.get<Applicant>(`/applicants/${id}`);
    setForm(a);
    return a;
  }, [id]);

  const set = <K extends keyof Applicant>(k: K, v: Applicant[K]) => setForm((f) => ({ ...f, [k]: v }));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const saved = id ? await api.put<Applicant>(`/applicants/${id}`, form) : await api.post<Applicant>('/applicants', form);
      const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
      toast(`${id ? 'Updated' : 'Saved'} ${saved.firstName} ${saved.surname} (${saved.nationalId}): ${plural(saved.qualifications.length, 'qualification')}, ${plural(saved.experience.length, 'job')}, ${plural(saved.skills.length, 'skill')}.`);
      if (id) setForm(saved);
      else navigate(`/applicants/${saved.applicantId}`);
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

  const remove = async () => {
    const ok = await confirm({
      title: 'Delete applicant?',
      message: `${form.firstName} ${form.surname} and all of their qualifications, work experience, skills, portal applications and portal sign-in will be permanently removed.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.del(`/applicants/${id}`);
      toast(`Deleted ${form.firstName} ${form.surname}.`);
      navigate('/applicants');
    } catch (err) {
      toast((err as Error).message, true);
    }
  };

  if (id && loading) return <p className="muted">Loading…</p>;
  if (loadError) return <div className="notice bad">{loadError}</div>;

  const inv = (k: string) => (errors[k] ? 'invalid' : '');

  return (
    <form onSubmit={save} noValidate>
      <div className="page-head">
        <div>
          <h1>{id ? `${form.firstName} ${form.surname}` : 'New applicant'}</h1>
          <p>Fields marked <span style={{ color: 'var(--bad)' }}>*</span> are required.</p>
        </div>
        <div className="row">
          <a className="btn" href="#/applicants">Search</a>
          {id && <button type="button" className="btn danger" onClick={remove}>Delete</button>}
          <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : id ? 'Update' : 'Save'}</button>
        </div>
      </div>

      <div className="card">
        <div className="card-head"><h2>Personal details</h2></div>
        <div className="grid">
          <Field label="First name" required error={errors.firstName} htmlFor="firstName">
            <input id="firstName" className={`input ${inv('firstName')}`} value={form.firstName} onChange={(e) => set('firstName', e.target.value)} />
          </Field>
          <Field label="Surname" required error={errors.surname} htmlFor="surname">
            <input id="surname" className={`input ${inv('surname')}`} value={form.surname} onChange={(e) => set('surname', e.target.value)} />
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
            <input id="phone" className={`input ${inv('phone')}`} inputMode="tel" value={form.phone} onChange={(e) => set('phone', e.target.value)} />
          </Field>
          <Field label="Email" error={errors.email} htmlFor="email">
            <input id="email" type="email" className={`input ${inv('email')}`} value={form.email} onChange={(e) => set('email', e.target.value)} />
          </Field>
          <Field label="Date applied" required error={errors.dateApplied} htmlFor="dateApplied">
            <input id="dateApplied" type="date" className={`input ${inv('dateApplied')}`} value={form.dateApplied} max={today()} onChange={(e) => set('dateApplied', e.target.value)} />
          </Field>
          <Field label="Vacancy applied for" error={errors.vacancyId} hint="Optional" htmlFor="vacancyId">
            <select id="vacancyId" className={`input ${inv('vacancyId')}`} value={form.vacancyId ?? ''} onChange={(e) => set('vacancyId', e.target.value ? Number(e.target.value) : null)}>
              <option value="">None</option>
              {vacancies?.map((v) => <option key={v.vacancyId} value={v.vacancyId}>{v.jobTitle}{v.status === 'Closed' ? ' (closed)' : ''}</option>)}
            </select>
          </Field>
        </div>
      </div>

      <ApplicantSections form={form} setForm={setForm} errors={errors} tab={tab} setTab={setTab} />

      {id && <PortalCard applicantId={id} vacancies={vacancies ?? []} />}
    </form>
  );
}
