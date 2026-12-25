import { useEffect, useState } from 'react';
import { getHealth } from '../api/health.js';
import Problems from '../components/Problems.jsx';
import { useAuth } from '../context/auth.js';

function StatusRow({ label, state }) {
  const styles = {
    Connected: 'bg-emerald-100 text-emerald-800',
    'Not connected': 'bg-red-100 text-red-800',
    'Checking…': 'bg-slate-100 text-slate-700',
    Unknown: 'bg-slate-100 text-slate-700',
  };

  return (
    <li className="flex items-center justify-between py-3">
      <span>{label}</span>
      <span className={`rounded-full px-3 py-1 text-sm font-medium ${styles[state]}`}>{state}</span>
    </li>
  );
}

export default function Status() {
  const { user } = useAuth();
  const [status, setStatus] = useState({ server: 'Checking…', database: 'Checking…' });

  useEffect(() => {
    let active = true;

    getHealth()
      .then((health) => ({
        server: 'Connected',
        database: health.database === 'connected' ? 'Connected' : 'Not connected',
      }))
      .catch(() => ({ server: 'Not connected', database: 'Unknown' }))
      .then((next) => {
        if (active) setStatus(next);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      <section className="max-w-md rounded-lg border border-slate-200 bg-white p-6">
        <h1 className="text-xl font-semibold">System status</h1>
        <ul className="mt-4 divide-y divide-slate-200" aria-live="polite">
          <StatusRow label="Server" state={status.server} />
          <StatusRow label="Database" state={status.database} />
        </ul>
      </section>
      {user && <Problems />}
    </>
  );
}
