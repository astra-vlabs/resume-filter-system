// Applicant self-service portal: browse open vacancies, keep a profile, apply, track applications.

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { PortalAccount } from '../../shared/types';
import { useFeedback } from '../src/components/ui';
import { navigate, useRoute } from '../src/router';
import { api, getToken, setToken, setUnauthorisedHandler } from './portalApi';
import { PortalContext, type PortalSession } from './session';
import { JobsView } from './views/JobsView';
import { JobView } from './views/JobView';
import { SignInView, RegisterView } from './views/SignInView';
import { ProfileView } from './views/ProfileView';
import { ApplicationsView } from './views/ApplicationsView';
import { AccountView, PasswordForm } from './views/AccountView';

export function PortalApp() {
  const [account, setAccount] = useState<PortalAccount | null>(null);
  const [checking, setChecking] = useState(!!getToken());
  const { toast } = useFeedback();
  const route = useRoute();

  const clear = useCallback(() => { setToken(null); setAccount(null); }, []);

  useEffect(() => {
    setUnauthorisedHandler(() => {
      clear();
      toast('Your session has ended. Please sign in again.', true);
      navigate('/signin');
    });
    if (getToken()) api.get<PortalAccount>('/me').then(setAccount).catch(clear).finally(() => setChecking(false));
  }, [clear, toast]);

  const session = useMemo<PortalSession>(() => ({
    account,
    setAccount,
    signIn: (token, a, next) => {
      setToken(token);
      setAccount(a);
      navigate(next ?? (a.hasProfile ? '/applications' : '/profile'));
    },
    signOut: () => {
      api.post('/logout').catch(() => {});
      clear();
      navigate('/');
    },
  }), [account, clear]);

  if (checking) return null;

  return (
    <PortalContext.Provider value={session}>
      <div className="shell portal">
        <header className="topbar">
          <a className="brandmark" href="#/" style={{ textDecoration: 'none' }}>
            <span className="logo" aria-hidden>SB</span>
            <span>Simbisa Brands <span className="muted" style={{ fontWeight: 500 }}>Careers</span></span>
          </a>
          <nav className="portal-nav" aria-label="Main">
            <NavLink to="/" active={route.parts[0] === undefined || route.parts[0] === 'jobs'}>Jobs</NavLink>
            {account && <>
              <NavLink to="/applications" active={route.parts[0] === 'applications'}>My applications</NavLink>
              <NavLink to="/profile" active={route.parts[0] === 'profile'}>My profile</NavLink>
              <NavLink to="/account" active={route.parts[0] === 'account'}>Account</NavLink>
            </>}
          </nav>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            {account ? (
              <>
                <span className="muted portal-who">{account.displayName ?? account.email}</span>
                <button className="btn sm" onClick={session.signOut}>Sign out</button>
              </>
            ) : (
              <>
                <a className="btn sm ghost" href="#/signin">Sign in</a>
                <a className="btn sm primary" href="#/register">Create account</a>
              </>
            )}
          </div>
        </header>
        <main>{account?.mustChangePassword ? <ForcedPasswordChange /> : renderRoute(route.parts, route.query, account)}</main>
        <footer className="statusbar">
          <span>Simbisa Brands · Human Resources</span>
          <span>Your details are used only for recruitment.</span>
        </footer>
      </div>
    </PortalContext.Provider>
  );
}

function NavLink({ to, active, children }: { to: string; active: boolean; children: ReactNode }) {
  return <a href={`#${to}`} aria-current={active ? 'page' : undefined}>{children}</a>;
}

function renderRoute(parts: string[], query: URLSearchParams, account: PortalAccount | null): ReactNode {
  const [a, b] = parts;
  const id = b && /^\d+$/.test(b) ? Number(b) : undefined;
  const signedIn = (node: ReactNode, here: string) => (account ? node : <SignInView next={here} notice="Sign in to continue." />);

  switch (a) {
    case undefined: return <JobsView />;
    case 'jobs': return id ? <JobView key={id} id={id} /> : <JobsView />;
    case 'signin': return <SignInView next={query.get('next') ?? undefined} />;
    case 'register': return <RegisterView next={query.get('next') ?? undefined} />;
    case 'profile': return signedIn(<ProfileView />, '/profile');
    case 'applications': return signedIn(<ApplicationsView />, '/applications');
    case 'account': return signedIn(<AccountView />, '/account');
  }
  return <div className="card"><h2>Page not found</h2><p className="muted" style={{ marginTop: 6 }}><a href="#/">See open jobs</a></p></div>;
}

function ForcedPasswordChange() {
  return (
    <div className="narrow">
      <div className="page-head"><div><h1>Choose a new password</h1><p>HR gave you a temporary password. Choose your own to continue.</p></div></div>
      <div className="card"><PasswordForm /></div>
    </div>
  );
}
