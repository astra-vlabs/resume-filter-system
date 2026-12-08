import { useState, type FormEvent } from 'react';
import { ROLES, type FieldErrors, type Role, type User } from '../../../shared/types';
import { api, ApiError } from '../api';
import { Field, Modal, useFeedback, useLoad } from '../components/ui';
import { useSession } from '../session';

interface Draft { userId?: number; username: string; fullName: string; role: Role; isActive: boolean; password: string }

export function UsersView() {
  const { user: me } = useSession();
  const { toast } = useFeedback();
  const { data, error, reload } = useLoad(() => api.get<User[]>('/users'), []);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [resetFor, setResetFor] = useState<User | null>(null);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>User accounts</h1>
          <p>Administrators can do everything; Officers cannot manage users or backups; Managers view and print reports only.</p>
        </div>
        <button className="btn primary" onClick={() => setDraft({ username: '', fullName: '', role: 'Officer', isActive: true, password: '' })}>New user</button>
      </div>

      {error && <div className="notice bad">{error}</div>}
      <div className="card">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Username</th><th>Full name</th><th>Role</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {data?.map((u) => (
                <tr key={u.userId}>
                  <td className="mono">{u.username}{u.userId === me.userId && <span className="muted"> (you)</span>}</td>
                  <td>{u.fullName}</td>
                  <td>{u.role}</td>
                  <td>
                    {u.isLocked ? <span className="badge bad">Locked</span> : u.isActive ? <span className="badge ok">Active</span> : <span className="badge">Inactive</span>}
                    {u.mustChangePassword && <span className="badge warn" style={{ marginLeft: 4 }}>Temporary password</span>}
                  </td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <button className="btn sm ghost" onClick={() => setDraft({ ...u, password: '' })}>Edit</button>
                    <button className="btn sm" onClick={() => setResetFor(u)}>{u.isLocked ? 'Unlock & reset' : 'Reset password'}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {draft && <UserDialog draft={draft} onClose={() => setDraft(null)} onSaved={(u, isNew) => { setDraft(null); reload(); toast(`${isNew ? 'Created' : 'Updated'} ${u.username} (${u.role}).`); }} />}
      {resetFor && <ResetDialog user={resetFor} onClose={() => setResetFor(null)} onDone={() => { setResetFor(null); reload(); toast(`${resetFor.username} is unlocked and must choose a new password at next login.`); }} />}
    </>
  );
}

function UserDialog({ draft, onClose, onSaved }: { draft: Draft; onClose: () => void; onSaved: (u: User, isNew: boolean) => void }) {
  const [d, setD] = useState(draft);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const isNew = !draft.userId;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setErrors({});
    setFormError('');
    try {
      const u = isNew ? await api.post<User>('/users', d) : await api.put<User>(`/users/${d.userId}`, d);
      onSaved(u, isNew);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fieldErrors);
        if (!Object.keys(err.fieldErrors).length) setFormError(err.message);
      }
    }
  };

  return (
    <Modal title={isNew ? 'New user' : `Edit ${draft.username}`} onClose={onClose}>
      <form onSubmit={save} noValidate className="stack" style={{ marginTop: 12 }}>
        <Field label="Username" required error={errors.username} htmlFor="u-name">
          <input id="u-name" className={`input ${errors.username ? 'invalid' : ''}`} value={d.username} onChange={(e) => setD({ ...d, username: e.target.value })} autoFocus />
        </Field>
        <Field label="Full name" required error={errors.fullName} htmlFor="u-full">
          <input id="u-full" className={`input ${errors.fullName ? 'invalid' : ''}`} value={d.fullName} onChange={(e) => setD({ ...d, fullName: e.target.value })} />
        </Field>
        <Field label="Role" required error={errors.role} htmlFor="u-role">
          <select id="u-role" className="input" value={d.role} onChange={(e) => setD({ ...d, role: e.target.value as Role })}>
            {ROLES.map((r) => <option key={r}>{r}</option>)}
          </select>
        </Field>
        {isNew && (
          <Field label="Temporary password" required error={errors.password} hint="At least 8 characters. The user must change it at first login." htmlFor="u-pw">
            <input id="u-pw" type="password" autoComplete="new-password" className={`input ${errors.password ? 'invalid' : ''}`} value={d.password} onChange={(e) => setD({ ...d, password: e.target.value })} />
          </Field>
        )}
        <label className="check"><input type="checkbox" checked={d.isActive} onChange={(e) => setD({ ...d, isActive: e.target.checked })} /> Active (inactive accounts cannot log in)</label>
        {formError && <div className="notice bad">{formError}</div>}
        <div className="actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary">{isNew ? 'Create user' : 'Save changes'}</button>
        </div>
      </form>
    </Modal>
  );
}

function ResetDialog({ user, onClose, onDone }: { user: User; onClose: () => void; onDone: () => void }) {
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post(`/users/${user.userId}/reset-password`, { password: pw });
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? Object.values(err.fieldErrors)[0] ?? err.message : 'Reset failed.');
    }
  };
  return (
    <Modal title={`Reset password for ${user.username}`} onClose={onClose}>
      <form onSubmit={submit} noValidate className="stack" style={{ marginTop: 12 }}>
        <p className="muted">This unlocks the account and sets a temporary password the user must change at next login.</p>
        <Field label="Temporary password" required error={error} htmlFor="r-pw">
          <input id="r-pw" type="password" autoComplete="new-password" className={`input ${error ? 'invalid' : ''}`} value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
        </Field>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary">Reset password</button>
        </div>
      </form>
    </Modal>
  );
}
