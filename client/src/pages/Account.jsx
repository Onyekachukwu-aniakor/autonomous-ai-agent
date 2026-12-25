import { useState } from 'react';
import { changePassword } from '../api/auth.js';
import { Button, Card, ErrorText, Field } from '../components/ui.jsx';
import { useAuth } from '../context/auth.js';
import { useAction } from '../hooks/useAction.js';

export default function Account() {
  const { user, setUser } = useAuth();
  const { busy, error, run } = useAction();
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const { repeat, ...values } = Object.fromEntries(new FormData(form));
    setDone(false);
    setProblem(repeat === values.newPassword ? '' : 'The two new passwords are not the same');
    if (repeat !== values.newPassword) return;
    if (await run(async () => setUser(await changePassword(values)))) {
      form.reset();
      setDone(true);
    }
  }

  return (
    <section className="max-w-md">
      <h1 className="text-xl font-semibold">Your account</h1>
      <p className="mb-4 text-slate-600">{user.name}, {user.email}</p>
      <Card>
        <form onSubmit={submit} className="space-y-4">
          <h2 className="font-semibold">Change your password</h2>
          <Field label="Current password" name="currentPassword" type="password" autoComplete="current-password" maxLength={200} required />
          <Field label="New password" name="newPassword" type="password" autoComplete="new-password" minLength={12} maxLength={72} required hint="At least 12 characters." />
          <Field label="New password again" name="repeat" type="password" autoComplete="new-password" required />
          <ErrorText>{problem || error}</ErrorText>
          <Button type="submit" disabled={busy}>{busy ? 'Please wait…' : 'Change password'}</Button>
          <p role="status">{done && 'Your password is changed. Any other device you were logged in on is now logged out.'}</p>
        </form>
      </Card>
    </section>
  );
}
