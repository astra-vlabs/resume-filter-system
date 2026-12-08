import { useState, type FormEvent } from 'react';
import { QUALIFICATION_LEVELS, type FieldErrors, type Vacancy } from '../../../shared/types';
import { api, ApiError } from '../api';
import { Field, SkillListEditor, useFeedback, useLoad } from '../components/ui';
import { navigate } from '../router';

type Form = Omit<Vacancy, 'minYears' | 'weightQual' | 'weightExp' | 'weightSkills'> & {
  minYears: string | number; weightQual: string | number; weightExp: string | number; weightSkills: string | number;
};

const blank = (): Form => ({
  jobTitle: '', department: '', minQualRank: 4, minYears: 0, mandatorySkills: [], desirableSkills: [],
  weightQual: 30, weightExp: 40, weightSkills: 30, status: 'Open',
});

export function VacancyFormView({ id }: { id?: number }) {
  const { toast } = useFeedback();
  const [form, setForm] = useState<Form>(blank);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);

  const { loading, error } = useLoad(async () => {
    if (!id) return null;
    const v = await api.get<Vacancy>(`/vacancies/${id}`);
    setForm(v);
    return v;
  }, [id]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const total = [form.weightQual, form.weightExp, form.weightSkills].reduce<number>((s, w) => s + (Number(w) || 0), 0);
  const totalOk = total === 100;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!totalOk) { setErrors({ weights: `Weights total ${total}; they must total 100.` }); return; }
    setBusy(true);
    setErrors({});
    try {
      const saved = id ? await api.put<Vacancy>(`/vacancies/${id}`, form) : await api.post<Vacancy>('/vacancies', form);
      toast(`${id ? 'Updated' : 'Saved'} vacancy ${saved.jobTitle}: weights ${saved.weightQual} / ${saved.weightExp} / ${saved.weightSkills}.`);
      if (id) setForm(saved);
      else navigate(`/vacancies/${saved.vacancyId}`);
    } catch (err) {
      if (err instanceof ApiError) { setErrors(err.fieldErrors); toast(err.message, true); }
    } finally {
      setBusy(false);
    }
  };

  if (id && loading) return <p className="muted">Loading…</p>;
  if (error) return <div className="notice bad">{error}</div>;
  const inv = (k: string) => (errors[k] ? 'invalid' : '');

  return (
    <form onSubmit={save} noValidate>
      <div className="page-head">
        <div>
          <h1>{id ? form.jobTitle || 'Vacancy' : 'New vacancy'}</h1>
          <p>Changing criteria or weights changes every future screening and report for this vacancy.</p>
        </div>
        <div className="row">
          <a className="btn" href="#/vacancies">All vacancies</a>
          {id && form.status === 'Open' && <a className="btn" href={`#/screening?vacancy=${id}`}>Filter and Score</a>}
          <button className="btn primary" disabled={busy || !totalOk}>{busy ? 'Saving…' : id ? 'Update' : 'Save'}</button>
        </div>
      </div>

      <div className="card">
        <div className="card-head"><h2>Job</h2></div>
        <div className="grid">
          <Field label="Job title" required error={errors.jobTitle} htmlFor="jobTitle">
            <input id="jobTitle" className={`input ${inv('jobTitle')}`} value={form.jobTitle} onChange={(e) => set('jobTitle', e.target.value)} />
          </Field>
          <Field label="Department" required error={errors.department} htmlFor="department">
            <input id="department" className={`input ${inv('department')}`} value={form.department} onChange={(e) => set('department', e.target.value)} />
          </Field>
          <Field label="Status" error={errors.status} htmlFor="status">
            <select id="status" className="input" value={form.status} onChange={(e) => set('status', e.target.value as Form['status'])}>
              <option>Open</option><option>Closed</option>
            </select>
          </Field>
        </div>
      </div>

      <div className="card">
        <div className="card-head"><h2>Minimum requirements</h2><span className="hint">Applicants failing any of these are rejected with the reason recorded.</span></div>
        <div className="grid">
          <Field label="Minimum qualification" required error={errors.minQualRank} htmlFor="minQual">
            <select id="minQual" className={`input ${inv('minQualRank')}`} value={form.minQualRank} onChange={(e) => set('minQualRank', Number(e.target.value))}>
              {QUALIFICATION_LEVELS.map((l) => <option key={l.rank} value={l.rank}>{l.rank}. {l.level}</option>)}
            </select>
          </Field>
          <Field label="Minimum years of experience" required error={errors.minYears} htmlFor="minYears">
            <input id="minYears" type="number" min={0} step={0.5} className={`input ${inv('minYears')}`} value={form.minYears} onChange={(e) => set('minYears', e.target.value)} />
          </Field>
        </div>
        <div className="grid" style={{ marginTop: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
          <Field label="Mandatory skills" error={errors.mandatorySkills} hint="All must be held to pass the filter." htmlFor="mand">
            <SkillListEditor id="mand" value={form.mandatorySkills} onChange={(v) => set('mandatorySkills', v)} invalid={!!errors.mandatorySkills} />
          </Field>
          <Field label="Desirable skills" error={errors.desirableSkills} hint="Raise the skills score but are not required." htmlFor="des">
            <SkillListEditor id="des" value={form.desirableSkills} onChange={(v) => set('desirableSkills', v)} invalid={!!errors.desirableSkills} />
          </Field>
        </div>
      </div>

      <div className="card">
        <div className="card-head"><h2>Weights</h2><span className="hint">How much each component counts toward the total score. Must total 100.</span></div>
        <div className="weights">
          {([['weightQual', 'Qualifications'], ['weightExp', 'Experience'], ['weightSkills', 'Skills']] as const).map(([k, label]) => (
            <Field key={k} label={label} required error={errors[k]} htmlFor={k}>
              <input id={k} type="number" min={0} max={100} className={`input ${inv(k) || (!totalOk ? 'invalid' : '')}`} value={form[k]} onChange={(e) => set(k, e.target.value)} />
            </Field>
          ))}
          <div className="field">
            <span className="label">Total</span>
            <span className={`total-pill ${totalOk ? 'ok' : 'bad'}`} aria-live="polite">{total} / 100</span>
          </div>
        </div>
        {(errors.weights || !totalOk) && <p className="field-error" style={{ marginTop: 10 }}>{errors.weights ?? `Weights total ${total}; adjust them to total 100 before saving.`}</p>}
      </div>
    </form>
  );
}
