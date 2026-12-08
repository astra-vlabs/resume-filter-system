import { useState, type FormEvent } from 'react';
import type { FieldErrors, PortalAccount } from '../../../shared/types';
import { ApiError } from '../../src/api';
import { Field, useFeedback } from '../../src/components/ui';
import { api } from '../portalApi';
import { usePortal } from '../session';

export function AccountView() {
  const { account } = usePortal();
  return (
    <div className="narrow">
      <div className="page-head"><div><h1>Account</h1><p>Signed in as {account!.email}</p></div></div>
      <div className="card"><h2 style={{ marginBottom: 14 }}>Change password</h2><PasswordForm /></div>
      <div className="card"><h2 style={{ marginBottom: 14 }}>Change email</h2><EmailForm /></div>
      <div className="card"><h2 style={{ marginBottom: 6 }}>Delete account</h2><DeleteForm /></div>
    </div>
  );
}

function useFormErrors() {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState('');
  const fail = (err: unknown) => {
    if (err instanceof ApiError && Object.keys(err.fieldErrors).length) { setErrors(err.fieldErrors); setError(''); }
    else { setErrors({}); setError((err as Error).message); }
  };
  const reset = () => { setErrors({}); setError(''); };
  return { errors, error, setErrors, fail, reset };
}

export function PasswordForm() {
  const { setAccount } = usePortal();
  const { toast } = useFeedback();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const f = useFormErrors();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    f.reset();
    if (next !== confirm) { f.setErrors({ confirm: 'The passwords do not match.' }); return; }
    try {
      setAccount(await api.post<PortalAccount>('/account/password', { currentPassword: current, newPassword: next }));
      setCurrent(''); setNext(''); setConfirm('');
      toast('Password changed.');
    } catch (err) { f.fail(err); }
  };

  return (
    <form className="stack" onSubmit={submit} noValidate>
      <Field label="Current password" error={f.errors.currentPassword} htmlFor="pw-current">
        <input id="pw-current" type="password" className="input" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
      </Field>
      <Field label="New password" error={f.errors.password} hint="At least 8 characters" htmlFor="pw-new">
        <input id="pw-new" type="password" className="input" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
      </Field>
      <Field label="Confirm new password" error={f.errors.confirm} htmlFor="pw-confirm">
        <input id="pw-confirm" type="password" className="input" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </Field>
      {f.error && <div className="notice bad" role="alert">{f.error}</div>}
      <div><button className="btn primary" disabled={!current || !next}>Change password</button></div>
    </form>
  );
}

function EmailForm() {
  const { setAccount } = usePortal();
  const { toast } = useFeedback();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const f = useFormErrors();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    f.reset();
    try {
      const a = await api.post<PortalAccount>('/account/email', { email, password });
      setAccount(a);
      setEmail(''); setPassword('');
      toast(`You now sign in with ${a.email}.`);
    } catch (err) { f.fail(err); }
  };

  return (
    <form className="stack" onSubmit={submit} noValidate>
      <Field label="New email" error={f.errors.email} hint="Your profile's contact email changes too." htmlFor="em-new">
        <input id="em-new" type="email" className="input" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label="Password" error={f.errors.password} htmlFor="em-pw">
        <input id="em-pw" type="password" className="input" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      {f.error && <div className="notice bad" role="alert">{f.error}</div>}
      <div><button className="btn" disabled={!email || !password}>Change email</button></div>
    </form>
  );
}

function DeleteForm() {
  const { signOut } = usePortal();
  const { toast, confirm } = useFeedback();
  const [password, setPassword] = useState('');
  const f = useFormErrors();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    f.reset();
    const ok = await confirm({
      title: 'Delete your account?',
      message: 'Your profile, all your applications and your sign-in will be permanently deleted. This cannot be undone.',
      confirmLabel: 'Delete everything', danger: true,
    });
    if (!ok) return;
    try {
      await api.post('/account/delete', { password });
      toast('Your account and details have been deleted.');
      signOut();
    } catch (err) { f.fail(err); }
  };

  return (
    <form className="stack" onSubmit={submit} noValidate>
      <p className="muted">Permanently removes your profile, applications and sign-in from Simbisa Brands' records.</p>
      <Field label="Password" error={f.errors.password} htmlFor="del-pw">
        <input id="del-pw" type="password" className="input" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      {f.error && <div className="notice bad" role="alert">{f.error}</div>}
      <div><button className="btn danger" disabled={!password}>Delete my account</button></div>
    </form>
  );
}
