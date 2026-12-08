import type { DashboardStats } from '../../../shared/types';
import { api } from '../api';
import { BarChart, ChartCard, ColumnChart, NEUTRAL, SERIES, ShareBar, StatTile } from '../components/charts';
import { useLoad } from '../components/ui';
import { navigate } from '../router';
import { STAFF, ADMIN, useSession } from '../session';

const SHORT_LEVEL: Record<string, string> = {
  'None recorded': 'None', 'O-Level': 'O-Level', 'A-Level': 'A-Level', Certificate: 'Cert.', Diploma: 'Diploma',
  "Bachelor's Degree": "Bachelor's", "Master's Degree": "Master's", Doctorate: 'Doctorate',
};
const shortDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const longDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export function HomeView() {
  const { user, can } = useSession();
  const { data: d, error } = useLoad(() => api.get<DashboardStats>('/dashboard'), []);
  const staff = can(STAFF);

  const tasks = [
    { title: 'Capture an applicant', body: 'Personal details, qualifications, work history and skills.', to: '#/applicants/new', roles: STAFF },
    { title: 'Portal accounts', body: 'Applicants who manage their own profile and apply online. Share the portal address.', to: '#/applicants/portal', roles: STAFF },
    { title: 'Create a vacancy', body: 'Minimum requirements, mandatory and desirable skills, and weights.', to: '#/vacancies/new', roles: STAFF },
    { title: 'Filter and Score', body: 'Screen applicants against an open vacancy and rank them.', to: '#/screening', roles: STAFF },
    { title: 'Shortlist report', body: 'Print or export the ranked shortlist for interview scheduling.', to: '#/reports/shortlist', roles: ['Administrator', 'Officer', 'Manager'] as const },
    { title: 'User accounts', body: 'Create accounts, assign roles, unlock and reset passwords.', to: '#/admin/users', roles: ADMIN },
  ];

  const weekly = d?.weekly ?? [];
  const last4 = weekly.slice(-4).reduce((n, w) => n + w.applicants, 0);
  // Blue, teal, orange validated all-pairs on white; withdrawn is out of play, so it recedes to grey.
  const statusColor = { Submitted: SERIES[0], Shortlisted: SERIES[2], Unsuccessful: SERIES[1], Withdrawn: NEUTRAL } as const;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Good {greeting()}, {user.fullName.split(' ')[0]}</h1>
          <p>The system recommends; HR decides. Criteria and weights are shown on every shortlist.</p>
        </div>
      </div>

      {error && <div className="notice bad" style={{ marginBottom: 16 }}>{error}</div>}

      <div className="kpis">
        <StatTile label="Applicants on record" value={d ? d.totals.applicants : '—'} trend={weekly.map((w) => w.applicants)}
          note={d && `${last4} new in the last 4 weeks`} href={staff ? '#/applicants' : '#/reports/applicants'} />
        <StatTile label="Open vacancies" value={d ? d.totals.openVacancies : '—'} note={d && `${d.totals.closedVacancies} closed`} href={staff ? '#/vacancies' : undefined} />
        <StatTile label="Portal applications" value={d ? d.totals.activeApplications : '—'}
          note={d && `${d.totals.portalAccounts} applicant account${d.totals.portalAccounts === 1 ? '' : 's'}`} href={staff ? '#/applicants/portal' : undefined} />
        <StatTile label="Shortlisted" value={d ? d.totals.shortlisted : '—'} note="Portal applications marked Shortlisted" />
      </div>

      <div className="dash-grid">
        <ChartCard className="span-8" title="New applicants per week" subtitle="Last 12 weeks, by date applied · HR-captured and portal">
          <ColumnChart ariaLabel="New applicants per week, last 12 weeks" unit=" applicants"
            data={weekly.map((w) => ({ label: shortDate(w.weekStart), value: w.applicants, detail: `Week of ${longDate(w.weekStart)}` }))} />
        </ChartCard>

        <ChartCard className="span-4" title="Portal applications" subtitle="Where each application stands">
          <ShareBar ariaLabel="Portal applications by status" emptyText="No portal applications yet."
            parts={(d?.applicationStatus ?? []).map((s) => ({ label: s.status, value: s.count, color: statusColor[s.status] }))} />
        </ChartCard>

        <ChartCard className="span-6" title="Applicants per open vacancy" subtitle={staff ? 'Captured against the vacancy or applied through the portal · click to screen' : 'Captured against the vacancy or applied through the portal'}>
          <BarChart ariaLabel="Applicants linked to each open vacancy" unit=" applicants" emptyText="No open vacancies."
            data={(d?.perVacancy ?? []).map((v) => ({ label: v.jobTitle, value: v.applicants }))}
            onSelect={(i) => {
              const v = d!.perVacancy[i];
              navigate(staff ? `/screening?vacancy=${v.vacancyId}` : `/reports/shortlist?vacancy=${v.vacancyId}&linked=1`);
            }} />
        </ChartCard>

        <ChartCard className="span-6" title="Highest qualification" subtitle="All applicants on record, lowest to highest level">
          <ColumnChart ariaLabel="Applicants by highest qualification" unit=" applicants" labelEvery={1} mark="peak" height={210}
            data={(d?.qualifications ?? []).map((q) => ({ label: SHORT_LEVEL[q.level] ?? q.level, value: q.applicants, detail: q.level }))} />
        </ChartCard>
      </div>

      <h3 style={{ margin: '28px 0 12px' }}>Quick actions</h3>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
        {tasks.map((t) => {
          const allowed = can([...t.roles]);
          return (
            <a key={t.title} href={allowed ? t.to : undefined} className="card" aria-disabled={!allowed}
              style={{ textDecoration: 'none', opacity: allowed ? 1 : 0.5, cursor: allowed ? 'pointer' : 'not-allowed', padding: 16 }}>
              <h2 style={{ fontSize: 14 }}>{t.title}</h2>
              <p className="muted" style={{ marginTop: 4, fontSize: 13 }}>{t.body}</p>
            </a>
          );
        })}
      </div>
    </>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
}
