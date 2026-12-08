import { useState } from 'react';
import type { Application, PublicVacancy, RequirementCheck } from '../../../shared/types';
import { useFeedback, useLoad } from '../../src/components/ui';
import { TargetBar } from '../../src/components/charts';
import { levelOfRank } from '../../../shared/types';
import { navigate } from '../../src/router';
import { api } from '../portalApi';
import { usePortal } from '../session';

export function JobView({ id }: { id: number }) {
  const { account } = usePortal();
  const { toast } = useFeedback();
  const { data: job, error } = useLoad(() => api.get<PublicVacancy>(`/vacancies/${id}`), [id]);
  const ready = !!account?.hasProfile;
  const { data: check } = useLoad(() => (ready ? api.get<RequirementCheck>(`/vacancies/${id}/check`) : Promise.resolve(undefined)), [id, ready]);
  const { data: applications, reload } = useLoad(() => (account ? api.get<Application[]>('/applications') : Promise.resolve([])), [account?.accountId]);
  const [busy, setBusy] = useState(false);

  const existing = applications?.find((a) => a.vacancyId === id && a.status !== 'Withdrawn');

  const apply = async () => {
    setBusy(true);
    try {
      await api.post<Application>('/applications', { vacancyId: id });
      toast(`Application sent for ${job?.jobTitle}. You can follow it under My applications.`);
      reload();
    } catch (err) {
      toast((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  };

  if (error) return <div className="card"><h2>This job is no longer open</h2><p className="muted" style={{ marginTop: 6 }}>{error} <a href="#/">See open jobs</a></p></div>;
  if (!job) return <p className="muted">Loading…</p>;

  return (
    <div className="narrow" style={{ maxWidth: 720 }}>
      <p style={{ marginBottom: 12 }}><a href="#/" className="muted">← All jobs</a></p>
      <div className="page-head">
        <div>
          <p className="muted" style={{ textTransform: 'uppercase', letterSpacing: '0.06em', fontSize: 12 }}>{job.department}</p>
          <h1 style={{ fontSize: 26 }}>{job.jobTitle}</h1>
        </div>
      </div>

      <div className="card">
        <h2 style={{ marginBottom: 14 }}>Requirements</h2>
        <dl className="req-list">
          <dt>Qualification</dt><dd>{job.minQualification} or higher</dd>
          <dt>Experience</dt><dd>{job.minYears === 0 ? 'None required' : `At least ${job.minYears} year${job.minYears === 1 ? '' : 's'}`}</dd>
          <dt>Required skills</dt>
          <dd>{job.mandatorySkills.length ? <div className="chips">{job.mandatorySkills.map((s) => <span key={s} className="chip static">{s}</span>)}</div> : 'None'}</dd>
          {job.desirableSkills.length > 0 && <>
            <dt>An advantage</dt>
            <dd><div className="chips">{job.desirableSkills.map((s) => <span key={s} className="chip static">{s}</span>)}</div></dd>
          </>}
        </dl>
        <p className="hint" style={{ marginTop: 14 }}>Skills are matched to your profile by name, so list them with the same wording where they apply to you.</p>
      </div>

      {check?.detail && <MatchCard check={check} />}

      <div className="card">
        {!account ? (
          <>
            <h2>Apply for this job</h2>
            <p className="muted" style={{ margin: '6px 0 14px' }}>You need an account and a completed profile. It takes a few minutes, and you can then apply for any job with one click.</p>
            <div className="row">
              <a className="btn primary" href={`#/register?next=/jobs/${id}`}>Create an account</a>
              <a className="btn" href={`#/signin?next=/jobs/${id}`}>Sign in</a>
            </div>
          </>
        ) : !account.hasProfile ? (
          <>
            <h2>Complete your profile first</h2>
            <p className="muted" style={{ margin: '6px 0 14px' }}>Add your details, qualifications, work experience and skills. Then come back to apply.</p>
            <button className="btn primary" onClick={() => navigate('/profile')}>Complete my profile</button>
          </>
        ) : existing ? (
          <>
            <h2>You have applied</h2>
            <p className="muted" style={{ margin: '6px 0 14px' }}>Status: <strong>{existing.status}</strong>. Keep your profile up to date; HR always sees your latest details.</p>
            <a className="btn" href="#/applications">My applications</a>
          </>
        ) : (
          <>
            <h2>Apply with your profile</h2>
            {check && !check.meets ? (
              <div className="notice warn" style={{ margin: '10px 0 14px' }}>
                You can still apply, but applications that miss a minimum requirement are usually not shortlisted.
                If your profile is incomplete, <a href="#/profile">update it</a> first.
              </div>
            ) : <p className="muted" style={{ margin: '6px 0 14px' }}>HR sees your latest profile with your application.</p>}
            <button className="btn primary" onClick={apply} disabled={busy}>{busy ? 'Sending…' : 'Apply now'}</button>
          </>
        )}
      </div>
    </div>
  );
}

const years = (n: number) => `${n % 1 ? n.toFixed(1) : n} year${n === 1 ? '' : 's'}`;

/** The applicant's own profile against the job's public minimums. No scores: just pass or fail per requirement. */
function MatchCard({ check }: { check: RequirementCheck }) {
  const d = check.detail!;
  const heldCount = d.mandatory.filter((m) => m.held).length;
  return (
    <div className="card">
      <div className="card-head" style={{ marginBottom: 16 }}>
        <div>
          <h2>How your profile matches</h2>
          <p className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>Your profile against this job's minimum requirements</p>
        </div>
        <span className={`badge ${check.meets ? 'ok' : 'warn'}`}>{check.meets ? '✓ Meets all minimums' : 'Some minimums not met'}</span>
      </div>
      <TargetBar label="Qualification" yours={d.qualification.yours} required={d.qualification.required} max={7}
        yoursText={d.qualification.yours ? levelOfRank(d.qualification.yours) : 'None recorded'} requiredText={levelOfRank(d.qualification.required)} />
      <TargetBar label="Experience" yours={d.experience.yours} required={d.experience.required}
        max={Math.max(d.experience.required * 2, d.experience.yours, 1)}
        yoursText={years(d.experience.yours)} requiredText={years(d.experience.required)} />
      {d.mandatory.length > 0 && (
        <TargetBar label="Required skills" yours={heldCount} required={d.mandatory.length} max={d.mandatory.length}
          yoursText={`${heldCount} of ${d.mandatory.length}`} requiredText={`all ${d.mandatory.length}`} />
      )}
      {(d.mandatory.length > 0 || d.desirable.length > 0) && (
        <div className="chips" style={{ marginTop: 16 }}>
          {d.mandatory.map((m) => (
            <span key={m.skill} className={`chip static ${m.held ? 'held' : 'missing'}`}>{m.held ? '✓' : '✗'} {m.skill}</span>
          ))}
          {d.desirable.map((m) => (
            <span key={m.skill} className={`chip static ${m.held ? 'held' : ''}`}>{m.held ? '✓' : '+'} {m.skill} <span className="muted">(advantage)</span></span>
          ))}
        </div>
      )}
    </div>
  );
}
