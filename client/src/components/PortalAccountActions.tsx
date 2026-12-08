import { useState } from 'react';
import type { PortalAccountSummary } from '../../../shared/types';
import { api } from '../api';
import { Field, Modal, useFeedback } from './ui';

/** HR actions on one applicant portal account: enable/disable, unlock, temporary password, remove sign-in. */
export function PortalAccountActions({ account, onChange }: { account: PortalAccountSummary; onChange: () => void }) {
  const { toast, confirm } = useFeedback();
  const [resetting, setResetting] = useState(false);

  const run = async (fn: () => Promise<unknown>, done: string) => {
    try { await fn(); toast(done); onChange(); } catch (err) { toast((err as Error).message, true); }
  };
  const base = `/portal-accounts/${account.accountId}`;

  const removeLogin = async () => {
    const ok = await confirm({
      title: 'Remove portal sign-in?',
      message: `${account.email} will no longer be able to sign in. ${account.applicantId ? 'The applicant record and applications stay.' : ''}`,
      confirmLabel: 'Remove sign-in', danger: true,
    });
    if (ok) run(() => api.del(base), `Portal sign-in for ${account.email} removed.`);
  };

  return (
    <div className="row" style={{ flexWrap: 'nowrap' }}>
      {account.isLocked && <button type="button" className="btn sm" onClick={() => run(() => api.post(`${base}/unlock`), `${account.email} unlocked.`)}>Unlock</button>}
      <button type="button" className="btn sm" onClick={() => setResetting(true)}>Temporary password</button>
      <button type="button" className="btn sm" onClick={() => run(() => api.post(`${base}/active`, { isActive: !account.isActive }), `${account.email} ${account.isActive ? 'disabled' : 'enabled'}.`)}>
        {account.isActive ? 'Disable' : 'Enable'}
      </button>
      <button type="button" className="btn sm danger" onClick={removeLogin}>Remove sign-in</button>
      {resetting && <ResetPassword account={account} onClose={() => setResetting(false)} onDone={() => { setResetting(false); onChange(); }} />}
    </div>
  );
}

function ResetPassword({ account, onClose, onDone }: { account: PortalAccountSummary; onClose: () => void; onDone: () => void }) {
  const { toast } = useFeedback();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const save = async () => {
    try {
      await api.post(`/portal-accounts/${account.accountId}/reset-password`, { password });
      toast(`Temporary password set for ${account.email}. Give it to them; they must change it when they sign in.`);
      onDone();
    } catch (err) {
      setError((err as Error).message);
    }
  };
  return (
    <Modal title="Temporary password" onClose={onClose}>
      <p className="muted" style={{ marginBottom: 12 }}>For an applicant who forgot their password. It also unlocks the account. Confirm who you are speaking to before giving it out.</p>
      <Field label="Temporary password" error={error} hint="At least 8 characters" htmlFor="tmp-pw">
        <input id="tmp-pw" className="input" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" />
      </Field>
      <div className="actions">
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="button" className="btn primary" onClick={save} disabled={password.length < 8}>Set password</button>
      </div>
    </Modal>
  );
}
