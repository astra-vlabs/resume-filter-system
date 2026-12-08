import type { PublicVacancy } from '../../../shared/types';
import { useLoad } from '../../src/components/ui';
import { BarChart, ChartCard } from '../../src/components/charts';
import { api } from '../portalApi';
import { usePortal } from '../session';

export function JobsView() {
  const { account } = usePortal();
  const { data: jobs, error, loading } = useLoad(() => api.get<PublicVacancy[]>('/vacancies'), []);

  return (
    <>
      <div className="hero">
        <h1>Work with us</h1>
        <p>
          Open positions at Simbisa Brands. {account
            ? 'Choose a job to check the requirements and apply with your profile.'
            : <>Create a free account once, fill in your profile, and apply for any job with one click. <a href="#/register">Create an account</a>.</>}
        </p>
      </div>

      {error && <div className="notice bad">{error}</div>}
      {!loading && jobs?.length === 0 && (
        <div className="card empty">There are no open positions right now. Please check again soon{account ? '' : ', or create an account so your profile is ready'}.</div>
      )}

      {jobs && new Set(jobs.map((j) => j.department)).size > 1 && (
        <ChartCard title="Who's hiring" subtitle={`${jobs.length} open position${jobs.length === 1 ? '' : 's'} by department`} className="hiring">
          <BarChart ariaLabel="Open positions by department" unit=" open positions" format={String}
            data={byDepartment(jobs)} />
        </ChartCard>
      )}

      <div className="jobs" style={{ marginTop: 16 }}>
        {jobs?.map((j) => (
          <a key={j.vacancyId} className="card job" href={`#/jobs/${j.vacancyId}`}>
            <span className="dept">{j.department}</span>
            <h2>{j.jobTitle}</h2>
            <div className="reqs">
              <span className="chip static">{j.minQualification} or higher</span>
              <span className="chip static">{j.minYears === 0 ? 'No experience needed' : `${j.minYears}+ year${j.minYears === 1 ? '' : 's'} experience`}</span>
            </div>
            <span className="muted" style={{ marginTop: 'auto' }}>View and apply →</span>
          </a>
        ))}
      </div>
    </>
  );
}

function byDepartment(jobs: PublicVacancy[]) {
  const counts = new Map<string, number>();
  for (const j of jobs) counts.set(j.department, (counts.get(j.department) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([label, value]) => ({ label, value }));
}
