import { useState, type Dispatch, type SetStateAction } from 'react';
import { QUALIFICATION_LEVELS, type Applicant, type Experience, type FieldErrors, type Qualification } from '../../../shared/types';
import { today } from './ui';

export type ApplicantTab = 'qualifications' | 'experience' | 'skills';

const blankQual = (): Qualification => ({ qualLevel: '', fieldOfStudy: '', institution: '', yearObtained: null });
const blankJob = (): Experience => ({ jobTitle: '', employer: '', startDate: '', endDate: null });

/** The tab whose rows hold the first field error, so a failed save can show it. */
export function tabOfFirstError(errors: FieldErrors): ApplicantTab | undefined {
  const first = Object.keys(errors)[0]?.split('.')[0];
  return first === 'qualifications' || first === 'experience' || first === 'skills' ? first : undefined;
}

/** Qualifications, work experience and skills grids. Used by HR's applicant form and the applicant portal. */
export function ApplicantSections({ form, setForm, errors, tab, setTab }: {
  form: Applicant;
  setForm: Dispatch<SetStateAction<Applicant>>;
  errors: FieldErrors;
  tab: ApplicantTab;
  setTab: (t: ApplicantTab) => void;
}) {
  const [skillDraft, setSkillDraft] = useState('');

  const set = <K extends keyof Applicant>(k: K, v: Applicant[K]) => setForm((f) => ({ ...f, [k]: v }));
  const setRow = <K extends 'qualifications' | 'experience'>(k: K, i: number, patch: Partial<Applicant[K][number]>) =>
    setForm((f) => ({ ...f, [k]: f[k].map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const removeRow = (k: ApplicantTab, i: number) => setForm((f) => ({ ...f, [k]: (f[k] as unknown[]).filter((_, j) => j !== i) }));

  const addSkill = () => {
    const parts = skillDraft.split(/[;,]/).map((s) => s.trim()).filter(Boolean);
    setForm((f) => ({ ...f, skills: [...f.skills, ...parts.filter((p) => !f.skills.some((s) => s.toLowerCase() === p.toLowerCase()))] }));
    setSkillDraft('');
  };

  const tabErrors = (k: ApplicantTab) => Object.keys(errors).filter((e) => e.startsWith(`${k}.`)).length;
  const inv = (k: string) => (errors[k] ? 'invalid' : '');

  return (
      <div className="card">
        <div className="tabs" role="tablist">
          {(['qualifications', 'experience', 'skills'] as ApplicantTab[]).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
              {t === 'qualifications' ? 'Qualifications' : t === 'experience' ? 'Work experience' : 'Skills'}
              <span className={`count ${tabErrors(t) ? 'err' : ''}`}>{form[t].length}</span>
            </button>
          ))}
        </div>

        {tab === 'qualifications' && (
          <>
            <div className="table-wrap">
              <table className="edit">
                <thead><tr><th>Level *</th><th>Field of study</th><th>Institution</th><th style={{ width: 120 }}>Year obtained</th><th style={{ width: 40 }} /></tr></thead>
                <tbody>
                  {form.qualifications.map((q, i) => (
                    <tr key={i}>
                      <td>
                        <select className={`input ${inv(`qualifications.${i}.qualLevel`)}`} value={q.qualLevel} onChange={(e) => setRow('qualifications', i, { qualLevel: e.target.value })} aria-label="Qualification level">
                          <option value="">Select…</option>
                          {QUALIFICATION_LEVELS.map((l) => <option key={l.rank} value={l.level}>{l.level}</option>)}
                        </select>
                        {errors[`qualifications.${i}.qualLevel`] && <div className="field-error">{errors[`qualifications.${i}.qualLevel`]}</div>}
                      </td>
                      <td><input className="input" value={q.fieldOfStudy} onChange={(e) => setRow('qualifications', i, { fieldOfStudy: e.target.value })} aria-label="Field of study" /></td>
                      <td><input className="input" value={q.institution} onChange={(e) => setRow('qualifications', i, { institution: e.target.value })} aria-label="Institution" /></td>
                      <td>
                        <input className={`input ${inv(`qualifications.${i}.yearObtained`)}`} inputMode="numeric" value={q.yearObtained ?? ''} aria-label="Year obtained"
                          onChange={(e) => setRow('qualifications', i, { yearObtained: e.target.value === '' ? null : (e.target.value as unknown as number) })} />
                        {errors[`qualifications.${i}.yearObtained`] && <div className="field-error">{errors[`qualifications.${i}.yearObtained`]}</div>}
                      </td>
                      <td><button type="button" className="icon-btn" aria-label="Remove qualification" onClick={() => removeRow('qualifications', i)}>×</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {form.qualifications.length === 0 && <div className="empty">No qualifications yet. An applicant without one cannot pass a minimum-qualification check.</div>}
            </div>
            <button type="button" className="btn sm" style={{ marginTop: 12 }} onClick={() => set('qualifications', [...form.qualifications, blankQual()])}>Add qualification</button>
          </>
        )}

        {tab === 'experience' && (
          <>
            <div className="table-wrap">
              <table className="edit">
                <thead><tr><th>Job title *</th><th>Employer</th><th style={{ width: 160 }}>Start date *</th><th style={{ width: 160 }}>End date</th><th style={{ width: 40 }} /></tr></thead>
                <tbody>
                  {form.experience.map((x, i) => (
                    <tr key={i}>
                      <td>
                        <input className={`input ${inv(`experience.${i}.jobTitle`)}`} value={x.jobTitle} onChange={(e) => setRow('experience', i, { jobTitle: e.target.value })} aria-label="Job title" />
                        {errors[`experience.${i}.jobTitle`] && <div className="field-error">{errors[`experience.${i}.jobTitle`]}</div>}
                      </td>
                      <td><input className="input" value={x.employer} onChange={(e) => setRow('experience', i, { employer: e.target.value })} aria-label="Employer" /></td>
                      <td>
                        <input type="date" className={`input ${inv(`experience.${i}.startDate`)}`} value={x.startDate} max={today()} onChange={(e) => setRow('experience', i, { startDate: e.target.value })} aria-label="Start date" />
                        {errors[`experience.${i}.startDate`] && <div className="field-error">{errors[`experience.${i}.startDate`]}</div>}
                      </td>
                      <td>
                        <input type="date" className={`input ${inv(`experience.${i}.endDate`)}`} value={x.endDate ?? ''} min={x.startDate || undefined} onChange={(e) => setRow('experience', i, { endDate: e.target.value || null })} aria-label="End date" />
                        {errors[`experience.${i}.endDate`] ? <div className="field-error">{errors[`experience.${i}.endDate`]}</div> : !x.endDate && <div className="hint">Current job</div>}
                      </td>
                      <td><button type="button" className="icon-btn" aria-label="Remove job" onClick={() => removeRow('experience', i)}>×</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {form.experience.length === 0 && <div className="empty">No work experience yet. Leave the end date blank for a current job.</div>}
            </div>
            <button type="button" className="btn sm" style={{ marginTop: 12 }} onClick={() => set('experience', [...form.experience, blankJob()])}>Add job</button>
          </>
        )}

        {tab === 'skills' && (
          <>
            <div className="row" style={{ flexWrap: 'nowrap', maxWidth: 480 }}>
              <input className="input" placeholder="Type a skill and press Enter" value={skillDraft} onChange={(e) => setSkillDraft(e.target.value)} aria-label="New skill"
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSkill(); } }} />
              <button type="button" className="btn sm" onClick={addSkill} disabled={!skillDraft.trim()}>Add</button>
            </div>
            <p className="hint" style={{ margin: '8px 0 12px' }}>Skills are matched to vacancy criteria without regard to case. Use the same wording as the vacancy, e.g. “Cash handling”.</p>
            {form.skills.length ? (
              <div className="chips">
                {form.skills.map((s) => (
                  <span className="chip" key={s}>{s}<button type="button" aria-label={`Remove ${s}`} onClick={() => set('skills', form.skills.filter((x) => x !== s))}>×</button></span>
                ))}
              </div>
            ) : <div className="empty">No skills yet.</div>}
          </>
        )}
      </div>
  );
}
