import { useState } from 'react';
import { Navigate, useLocation } from 'react-router';
import { login } from '../api/auth.js';
import { errorText } from '../api/client.js';
import { useAuth } from '../context/auth.js';

const inputStyle = 'mt-1 w-full rounded-xl border border-line px-3 py-2';

export default function Login() {
  const { user, setUser } = useAuth();
  const { state } = useLocation();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={state?.from ?? '/'} replace />;

  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      setUser(await login(values));
    } catch (problem) {
      setError(errorText(problem));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-sm panel p-6">
      <h1 className="title">Staff login</h1>
      <label className="mt-4 block">
        Email
        <input name="email" type="email" autoComplete="username" required className={inputStyle} />
      </label>
      <label className="mt-4 block">
        Password
        <input name="password" type="password" autoComplete="current-password" required className={inputStyle} />
      </label>
      {error && <p role="alert" className="mt-4 text-bad">{error}</p>}
      <button disabled={busy} className="mt-6 w-full cursor-pointer rounded-xl bg-brand px-4 py-2 font-medium text-on-brand hover:bg-brand-dark disabled:opacity-60">
        {busy ? 'Logging in…' : 'Log in'}
      </button>
    </form>
  );
}
