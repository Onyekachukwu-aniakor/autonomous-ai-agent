import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { getWaiting } from '../api/admin.js';
import { logout } from '../api/auth.js';
import { useAuth } from '../context/auth.js';
import { WaitingContext } from '../context/waiting.js';
import { useLoad } from '../hooks/useLoad.js';
import EmailNotice from './EmailNotice.jsx';

const navStyle = ({ isActive }) =>
  `block rounded-md px-3 py-3 lg:p-0 ${isActive ? 'bg-teal-50 font-medium text-brand lg:bg-transparent' : 'text-slate-600 hover:text-brand'}`;

function Count({ value, label }) {
  if (!value) return null;
  return <span aria-label={`${value} ${label}`} className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">{value}</span>;
}

function MenuLink({ to, count, countLabel, children }) {
  return (
    <NavLink to={to} className={navStyle}>
      {children}
      <Count value={count} label={countLabel} />
    </NavLink>
  );
}

function MenuButton({ open, count, onClick, ref }) {
  const label = open ? 'Close menu' : count > 0 ? `Menu, ${count} waiting` : 'Menu';
  return (
    <button ref={ref} type="button" onClick={onClick} aria-label={label} aria-expanded={open} aria-controls="main-menu" className="-mr-2 ml-auto flex min-h-11 min-w-11 cursor-pointer items-center justify-end gap-2 rounded-md px-2 text-slate-700 hover:text-brand lg:hidden">
      {!open && <Count value={count} label="waiting in the menu" />}
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d={open ? 'M6 6l12 12M18 6L6 18' : 'M4 6h16M4 12h16M4 18h16'} />
      </svg>
    </button>
  );
}

export default function Layout() {
  const { user, setUser } = useAuth();
  const userId = user?._id;
  const load = useCallback(() => (userId ? getWaiting() : Promise.resolve(null)), [userId]);
  const { data, reload } = useLoad(load);

  // The small-screen menu belongs to the page it was opened on, so going to any page closes it.
  const { key: pageKey } = useLocation();
  const [menuPage, setMenuPage] = useState(null);
  const menuOpen = menuPage === pageKey;
  const menuButton = useRef(null);

  useEffect(() => {
    if (!menuOpen) return undefined;
    function closeOnEscape(event) {
      if (event.key !== 'Escape') return;
      setMenuPage(null);
      menuButton.current?.focus();
    }
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [menuOpen]);

  async function leave() {
    try {
      await logout();
      setUser(null);
    } catch {
      window.alert('You are still logged in, because the server could not be reached. Please try again.');
    }
  }

  const waiting = (data?.approvals ?? 0) + (data?.tickets ?? 0) + (data?.problems ?? 0);
  const account = user && (
    <>
      <Link to="/account" className="min-w-0 py-3 break-words hover:text-brand lg:py-0">{user.name}</Link>
      <button type="button" onClick={leave} className="shrink-0 cursor-pointer py-3 text-brand underline lg:py-0">Log out</button>
    </>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-5xl px-4 py-2 lg:py-4">
          <div className="flex items-center gap-x-3">
            <Link to="/" className="py-2 font-semibold sm:text-lg text-brand hover:text-brand-dark">
              AI Delivery Delay Agent
            </Link>
            <MenuButton ref={menuButton} open={menuOpen} count={waiting} onClick={() => setMenuPage(menuOpen ? null : pageKey)} />
            {user && <div className="ml-auto hidden min-w-0 items-center gap-4 text-sm lg:flex">{account}</div>}
          </div>
          <nav id="main-menu" aria-label="Main menu" className={`${!menuOpen ? 'hidden lg:flex' : 'flex'} flex-col lg:mt-3 lg:flex-row lg:flex-wrap lg:gap-x-5 lg:gap-y-2`}>
            {user && (
              <>
                <MenuLink to="/approvals" count={data?.approvals} countLabel="waiting">Approvals</MenuLink>
                <MenuLink to="/tickets" count={data?.tickets} countLabel="need a reply">Tickets</MenuLink>
                <MenuLink to="/cases">Cases</MenuLink>
                <MenuLink to="/customers">Customers</MenuLink>
                {user.role === 'admin' && <MenuLink to="/add-orders">Add orders</MenuLink>}
                <MenuLink to="/incidents">Incidents</MenuLink>
                <MenuLink to="/results">Results</MenuLink>
                <MenuLink to="/settings">Settings</MenuLink>
                {user.role === 'admin' && <MenuLink to="/staff">Staff</MenuLink>}
              </>
            )}
            <MenuLink to="/status" count={data?.problems} countLabel="kinds of problem">Status</MenuLink>
            {user && <div className="mt-2 flex items-center justify-between gap-4 border-t border-slate-200 px-3 pt-1 lg:hidden">{account}</div>}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6 wrap-anywhere lg:py-8">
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
