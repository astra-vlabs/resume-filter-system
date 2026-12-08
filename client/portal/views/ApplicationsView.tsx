import { APPLICATION_STATUSES, type Application, type ApplicationStatus, type PublicVacancy } from '../../../shared/types';
import { fmtDate, useFeedback, useLoad } from '../../src/components/ui';
import { ChartCard, NEUTRAL, SERIES, ShareBar, StatTile } from '../../src/components/charts';
import { api } from '../portalApi';
import { usePortal } from '../session';

const STATUS: Record<ApplicationStatus, { badge: string; text: string }> = {
  Submitted: { badge: '', text: 'Received. HR reviews applications after the vacancy closes.' },
  Shortlisted: { badge: 'ok', text: 'You have been shortlisted. HR will contact you about an interview.' },
  Unsuccessful: { badge: 'bad', text: 'Not taken further this time. Your profile stays on file for future jobs.' },
  Withdrawn: { badge: 'warn', text: 'You withdrew this application.' },
};

export function ApplicationsView() {
  const { account } = usePortal();
  const { toast, confirm } = useFeedback();
  const { data, error, loading, reload } = useLoad(() => api.get<Application[]>('/applications'), []);
  const { data: jobs } = useLoad(() => api.get<PublicVacancy[]>('/vacancies'), []);

  const withdraw = async (a: Application) => {
    const ok = await confirm({ title: 'Withdraw application?', message: `Your application for ${a.jobTitle} will be withdrawn. You can apply again while the job is open.`, confirmLabel: 'Withdraw', danger: true });
    if (!ok) return;
    try {
      await api.post(`/applications/${a.applicationId}/withdraw`);
      toast(`Application for ${a.jobTitle} withdrawn.`);
      reload();
    } catch (err) { toast((err as Error).message, true); }
  };

  return (
    <>
      <div className="page-head">
        <div><h1>My applications</h1><p>Every job you have applied for, and where it stands.</p></div>
        <a className="btn primary" href="#/">Find jobs</a>
      </div>
      {!account!.hasProfile && <div className="notice info" style={{ marginBottom: 16 }}>Start by <a href="#/profile">completing your profile</a>. You need it to apply.</div>}
      {error && <div className="notice bad">{error}</div>}
      {data && data.length > 0 && <Overview apps={data} openJobs={jobs} />}
      {!loading && data?.length === 0 && account!.hasProfile && <div className="card empty">You have not applied for anything yet. <a href="#/">See open jobs</a>.</div>}
      <div className="stack">
        {data?.map((a) => (
          <div key={a.applicationId} className="card">
            <div className="card-head" style={{ marginBottom: 6 }}>
              <div>
                <h2>{a.vacancyStatus === 'Open' ? <a href={`#/jobs/${a.vacancyId}`}>{a.jobTitle}</a> : a.jobTitle}</h2>
                <p className="muted">{a.department} · applied {fmtDate(a.appliedAt)}{a.vacancyStatus === 'Closed' ? ' · vacancy closed' : ''}</p>
              </div>
              <span className={`badge ${STATUS[a.status].badge}`}>{a.status}</span>
            </div>
            <p className="muted">{STATUS[a.status].text}</p>
            {a.vacancyStatus === 'Open' && (a.status === 'Submitted' || a.status === 'Shortlisted') && (
              <button className="btn sm danger" style={{ marginTop: 12 }} onClick={() => withdraw(a)}>Withdraw</button>
            )}
            {a.vacancyStatus === 'Open' && a.status === 'Withdrawn' && (
              <a className="btn sm" style={{ marginTop: 12 }} href={`#/jobs/${a.vacancyId}`}>Apply again</a>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

// Same colours as HR's dashboard: blue, teal, orange validated together on white; withdrawn recedes to grey.
const STATUS_COLOR: Record<ApplicationStatus, string> = { Submitted: SERIES[0], Shortlisted: SERIES[2], Unsuccessful: SERIES[1], Withdrawn: NEUTRAL };

function Overview({ apps, openJobs }: { apps: Application[]; openJobs?: PublicVacancy[] }) {
  const active = apps.filter((a) => a.status !== 'Withdrawn');
  const appliedTo = new Set(active.map((a) => a.vacancyId));
  const notYet = openJobs?.filter((j) => !appliedTo.has(j.vacancyId)).length;
  return (
    <div className="dash-grid" style={{ marginTop: 0, marginBottom: 16 }}>
      <div className="kpis span-7" style={{ alignContent: 'start' }}>
        <StatTile label="Active applications" value={active.length} note={`${apps.length - active.length} withdrawn`} />
        <StatTile label="Shortlisted" value={apps.filter((a) => a.status === 'Shortlisted').length} note="HR will contact you" />
        <StatTile label="Open jobs to explore" value={notYet ?? '—'} note="You have not applied for these yet" href="#/" />
      </div>
      <ChartCard className="span-5" title="Where your applications stand">
        <ShareBar ariaLabel="Your applications by status"
          parts={APPLICATION_STATUSES.map((st) => ({ label: st, value: apps.filter((a) => a.status === st).length, color: STATUS_COLOR[st] }))} />
      </ChartCard>
    </div>
  );
}
