import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Role, SessionUser } from '../../shared/types';
import { api, getToken, setToken, setUnauthorisedHandler } from './api';
import { MenuBar } from './components/MenuBar';
import { useFeedback } from './components/ui';
import { navigate, useRoute } from './router';
import { ADMIN, ALL, SessionContext, STAFF, type Session } from './session';
import { LoginView } from './views/LoginView';
import { ChangePasswordView } from './views/ChangePasswordView';
import { HomeView } from './views/HomeView';
import { ApplicantListView } from './views/ApplicantListView';
import { ApplicantFormView } from './views/ApplicantFormView';
import { VacancyListView } from './views/VacancyListView';
import { VacancyFormView } from './views/VacancyFormView';
import { ScreeningView } from './views/ScreeningView';
import { ShortlistReportView } from './views/ShortlistReportView';
import { ApplicantReportView } from './views/ApplicantReportView';
import { UsersView } from './views/UsersView';
import { BackupView } from './views/BackupView';
import { ErrorLogView } from './views/ErrorLogView';
import { HelpView } from './views/HelpView';
import { PortalAccountsView } from './views/PortalAccountsView';

export function App() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [checking, setChecking] = useState(!!getToken());
  const { toast } = useFeedback();

  const endSession = useCallback(() => {
    setToken(null);
    setUser(null);
    navigate('/');
  }, []);

  useEffect(() => {
    setUnauthorisedHandler(() => {
      endSession();
      toast('Your session has ended. Please log in again.', true);
    });
    if (getToken()) {
      api.get<SessionUser>('/auth/me').then(setUser).catch(() => setToken(null)).finally(() => setChecking(false));
    }
  }, [endSession, toast]);

  const session = useMemo<Session | null>(() => user && {
    user,
    setUser,
    can: (roles: Role[]) => roles.includes(user.role),
    logout: () => { api.post('/auth/logout').catch(() => {}); endSession(); },
  }, [user, endSession]);

  if (checking) return null;
  if (!session) return <LoginView onLogin={(token, u) => { setToken(token); setUser(u); navigate('/'); }} />;

  return (
    <SessionContext.Provider value={session}>
      {session.user.mustChangePassword ? <ForcedPasswordChange /> : <Shell />}
    </SessionContext.Provider>
  );
}

function ForcedPasswordChange() {
  return (
    <div className="login-wrap">
      <div className="login" style={{ width: 'min(420px, 100%)' }}>
        <ChangePasswordView forced />
      </div>
    </div>
  );
}

function Shell() {
  const route = useRoute();
  return (
    <SessionContext.Consumer>
      {(s) => (
        <div className="shell">
          <header className="topbar">
            <a className="brandmark" href="#/" style={{ textDecoration: 'none' }}>
              <span className="logo" aria-hidden>RF</span>
              <span>Resume Filter</span>
            </a>
            <MenuBar />
            <div className="userchip">
              <span>{s.user.fullName}</span>
              <span className="role">{s.user.role}</span>
            </div>
          </header>
          <main>{renderRoute(route.parts, route.query, s.can)}</main>
          <footer className="statusbar">
            <span>Simbisa Brands · HR Department</span>
            <span>Signed in as {s.user.username}</span>
          </footer>
        </div>
      )}
    </SessionContext.Consumer>
  );
}

function Guard({ roles, can, children }: { roles: Role[]; can: (r: Role[]) => boolean; children: ReactNode }) {
  if (!can(roles)) {
    return (
      <div className="card">
        <h2>Not available for your role</h2>
        <p className="muted" style={{ marginTop: 6 }}>Ask the HR Administrator if you need access to this part of the system.</p>
      </div>
    );
  }
  return <>{children}</>;
}

function renderRoute(parts: string[], query: URLSearchParams, can: (r: Role[]) => boolean): ReactNode {
  const [a, b] = parts;
  const id = b && /^\d+$/.test(b) ? Number(b) : undefined;
  const g = (roles: Role[], node: ReactNode) => <Guard roles={roles} can={can}>{node}</Guard>;

  switch (a) {
    case undefined: return <HomeView />;
    case 'applicants':
      if (b === 'new') return g(STAFF, <ApplicantFormView key="new" />);
      if (b === 'portal') return g(STAFF, <PortalAccountsView />);
      if (id) return g(STAFF, <ApplicantFormView key={id} id={id} />);
      return g(STAFF, <ApplicantListView />);
    case 'vacancies':
      if (b === 'new') return g(STAFF, <VacancyFormView key="new" />);
      if (id) return g(STAFF, <VacancyFormView key={id} id={id} />);
      return g(STAFF, <VacancyListView />);
    case 'screening': return g(STAFF, <ScreeningView initialVacancy={Number(query.get('vacancy')) || undefined} />);
    case 'reports':
      if (b === 'shortlist') return g(ALL, <ShortlistReportView vacancyId={Number(query.get('vacancy')) || undefined} onlyLinked={query.get('linked') === '1'} />);
      if (b === 'applicants') return g(ALL, <ApplicantReportView />);
      break;
    case 'admin':
      if (b === 'users') return g(ADMIN, <UsersView />);
      if (b === 'backup') return g(ADMIN, <BackupView />);
      if (b === 'errors') return g(ADMIN, <ErrorLogView />);
      break;
    case 'account': return <ChangePasswordView />;
    case 'help': return <HelpView />;
  }
  return <div className="card"><h2>Page not found</h2><p className="muted" style={{ marginTop: 6 }}><a href="#/">Go to the home screen</a></p></div>;
}
