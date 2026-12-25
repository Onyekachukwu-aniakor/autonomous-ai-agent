import { useCallback } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { getWaiting } from '../api/admin.js';
import { logout } from '../api/auth.js';
import { useAuth } from '../context/auth.js';
import { WaitingContext } from '../context/waiting.js';
import { useLoad } from '../hooks/useLoad.js';
import EmailNotice from './EmailNotice.jsx';

const navStyle = ({ isActive }) => (isActive ? 'font-medium text-brand' : 'text-slate-600 hover:text-brand');

function MenuLink({ to, count, countLabel, children }) {
  return (
    <NavLink to={to} className={navStyle}>
      {children}
      {count > 0 && <span aria-label={`${count} ${countLabel}`} className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">{count}</span>}
    </NavLink>
  );
}

export default function Layout() {
  const { user, setUser } = useAuth();
  const userId = user?._id;
  const load = useCallback(() => (userId ? getWaiting() : Promise.resolve(null)), [userId]);
  const { data, reload } = useLoad(load);

  async function leave() {
    try {
      await logout();
      setUser(null);
    } catch {
      window.alert('You are still logged in, because the server could not be reached. Please try again.');
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-5xl px-4 py-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <Link to="/" className="text-lg font-semibold text-brand hover:text-brand-dark">
              Delivery Agent
            </Link>
            {user && (
              <div className="ml-auto flex items-center gap-4 text-sm">
                <Link to="/account" className="hover:text-brand">{user.name}</Link>
                <button type="button" onClick={leave} className="cursor-pointer text-brand underline">Log out</button>
              </div>
            )}
          </div>
          <nav className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
            {user && (
              <>
                <MenuLink to="/approvals" count={data?.approvals} countLabel="waiting">Approvals</MenuLink>
                <MenuLink to="/tickets" count={data?.tickets} countLabel="need a reply">Tickets</MenuLink>
                <MenuLink to="/cases">Cases</MenuLink>
                <MenuLink to="/customers">Customers</MenuLink>
                <MenuLink to="/incidents">Incidents</MenuLink>
                <MenuLink to="/results">Results</MenuLink>
                <MenuLink to="/settings">Settings</MenuLink>
                {user.role === 'admin' && <MenuLink to="/staff">Staff</MenuLink>}
              </>
            )}
            <MenuLink to="/status" count={data?.problems} countLabel="kinds of problem">Status</MenuLink>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">
        {data?.offSwitch && (
          <p className="mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm text-red-900">
            The agent is switched off, so it sends nothing to customers. Approved messages wait until it is switched on in <Link to="/settings" className="underline">Settings</Link>.
          </p>
        )}
        <EmailNotice mode={data?.emailMode} />
        <WaitingContext value={{ data, reload }}>
          <Outlet />
        </WaitingContext>
      </main>
    </div>
  );
}
