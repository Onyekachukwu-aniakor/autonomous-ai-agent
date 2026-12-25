import { useState } from 'react';
import { addUser, listUsers, updateUser } from '../api/admin.js';
import { Button, Card, ErrorText, Field, inputStyle } from '../components/ui.jsx';
import { useAuth } from '../context/auth.js';
import { useAction } from '../hooks/useAction.js';
import { useLoad } from '../hooks/useLoad.js';

const ROLES = { agent: 'Staff', admin: 'Admin' };
const PASSWORD = { type: 'password', autoComplete: 'new-password', minLength: 12, maxLength: 72, required: true, hint: 'At least 12 characters. Give it to them privately, and ask them to change it.' };

function AddStaff({ onDone }) {
  const { busy, error, run } = useAction();
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    if (await run(() => addUser(values))) {
      form.reset();
      onDone(`${values.name} can now log in.`);
    }
  }
  return (
    <Card>
      <form onSubmit={submit}>
        <h2 className="mb-4 font-semibold">Add someone</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" name="name" maxLength={100} required autoComplete="off" />
          <Field label="Email" name="email" type="email" required autoComplete="off" />
          <Field label="First password" name="password" {...PASSWORD} />
          <label className="block">
            Role
            <select name="role" defaultValue="agent" className={inputStyle}>
              {Object.entries(ROLES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <span className="mt-1 block text-sm text-slate-600">Admins can also change settings and staff.</span>
          </label>
        </div>
        <ErrorText>{error}</ErrorText>
        <Button type="submit" disabled={busy} className="mt-4">{busy ? 'Please wait…' : 'Add'}</Button>
      </form>
    </Card>
  );
}

function Person({ person, isMe, onDone }) {
  const { busy, error, run } = useAction();
  const [resetting, setResetting] = useState(false);
  const { _id, name, email, role, active } = person;
  const change = async (values, message) => (await run(() => updateUser(_id, values))) && onDone(message);

  const switchOff = () => window.confirm(`Switch off ${name}? They will be logged out at once and cannot log in.`) && change({ active: false }, `${name} can no longer log in.`);
  const switchRole = () => {
    const next = role === 'admin' ? 'agent' : 'admin';
    const question = next === 'admin' ? `Make ${name} an admin? They will be able to change settings and staff.` : `Remove admin access from ${name}?`;
    if (window.confirm(question)) change({ role: next }, `${name} is now ${next === 'admin' ? 'an admin' : 'staff'}.`);
  };
  async function reset(event) {
    event.preventDefault();
    const { password } = Object.fromEntries(new FormData(event.currentTarget));
    if (await change({ password }, `${name} has a new password and must log in again.`)) setResetting(false);
  }

  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <p className="font-medium break-words">{name}{isMe && ' (you)'}</p>
          <p className="text-sm break-words text-slate-600">{email}, {ROLES[role].toLowerCase()}{!active && ', switched off'}</p>
        </div>
        {!isMe && active && (
          <>
            <Button look="plain" disabled={busy} onClick={switchRole}>{role === 'admin' ? 'Remove admin' : 'Make admin'}</Button>
            <Button look="plain" disabled={busy} onClick={() => setResetting(!resetting)}>{resetting ? 'Cancel' : 'New password'}</Button>
            <Button look="danger" disabled={busy} onClick={switchOff}>Switch off</Button>
          </>
        )}
        {!isMe && !active && <Button look="plain" disabled={busy} onClick={() => change({ active: true }, `${name} can log in again.`)}>Switch on</Button>}
      </div>
      {resetting && active && (
        <form onSubmit={reset} className="mt-3 max-w-sm">
          <Field label={`New password for ${name}`} name="password" {...PASSWORD} />
          <Button type="submit" disabled={busy} className="mt-3">Save password</Button>
        </form>
      )}
      <ErrorText>{error}</ErrorText>
    </li>
  );
}

export default function Staff() {
  const { data: users, error, reload } = useLoad(listUsers);
  const { user } = useAuth();
  const [done, setDone] = useState('');
  function finished(message) {
    setDone(message);
    reload();
  }

  return (
    <section>
      <h1 className="text-xl font-semibold">Staff</h1>
      <p className="mt-1 text-slate-600">People are switched off, not deleted, so past decisions still show who made them.</p>
      <p role="status" className={done && 'mt-4 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-emerald-900'}>{done}</p>
      <ErrorText>{error}</ErrorText>
      {!users && !error && <p className="mt-6">Loading…</p>}
      {users && (
        <ul className="my-4 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {users.map((person) => <Person key={person._id} person={person} isMe={person._id === user._id} onDone={finished} />)}
        </ul>
      )}
      <AddStaff onDone={finished} />
    </section>
  );
}
