import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { getWaiting } from '../api/admin.js';
import { logout } from '../api/auth.js';
import { useAuth } from '../context/auth.js';
import { WaitingContext } from '../context/waiting.js';
import { initials } from '../format.js';
import { useLoad } from '../hooks/useLoad.js';
import EmailNotice from './EmailNotice.jsx';
import Icon from './Icon.jsx';
import LookSwitch from './LookSwitch.jsx';

// `small` is for the top bar, where it shares a phone's width with the theme and the menu.
function Logo({ small }) {
  return (
    <Link to="/" className={`flex min-w-0 items-center rounded-xl leading-tight font-semibold ${small ? 'gap-2 text-xs sm:text-base' : 'gap-3 p-2'}`}>
      <svg viewBox="0 0 38 38" aria-hidden="true" className="size-9 shrink-0">
        <rect width="38" height="38" rx="11" fill="var(--van)" />
        <path d="M9 15l10-5 10 5v10l-10 5-10-5z" fill="#fff" />
        <path d="M9 15l10 5 10-5M19 20v10" stroke="var(--van)" strokeWidth="2" fill="none" />
      </svg>
      <span className={small ? 'max-w-24 min-w-0 overflow-hidden sm:max-w-none' : ''}>AI Delivery Delay Agent</span>
    </Link>
  );
}

function Count({ value, label }) {
  if (!value) return null;
  return <span aria-label={`${value} ${label}`} className="ml-auto rounded-full bg-warn-soft px-2 py-0.5 text-xs font-semibold text-warn">{value}</span>;
}

function MenuLink({ to, icon, count, countLabel, children }) {
  return (
    <NavLink to={to} end={to === '/'} className="mb-0.5 flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium">
      <Icon name={icon} />
      {children}
      <Count value={count} label={countLabel} />
    </NavLink>
  );
}

function Search() {
  const navigate = useNavigate();
  function submit(event) {
    event.preventDefault();
    const { find } = event.currentTarget.elements;
    navigate(`/parcels?${new URLSearchParams({ search: find.value.trim() })}`);
    event.currentTarget.reset();
  }
  return (
    <form onSubmit={submit} className="order-last col-span-full flex h-11 items-center gap-2 rounded-2xl border border-line bg-card px-3 text-muted focus-within:border-brand lg:order-none lg:max-w-md lg:flex-1 lg:basis-0">
      <Icon name="find" />
      <input name="find" type="search" required minLength={2} maxLength={100} aria-label="Find a parcel" placeholder="Find an order or customer" className="min-w-0 flex-1 bg-transparent text-ink outline-none" />
    </form>
  );
}

// The menu down the side. Below 1024 px it slides in from the menu button.
function Side({ user, data, open, onClose, onLeave }) {
  return (
    <div className={`side fixed inset-y-0 left-0 z-40 flex w-[min(18rem,86vw)] flex-col overflow-y-auto p-3 transition-[translate,visibility] duration-200 lg:visible lg:sticky lg:top-0 lg:h-screen lg:w-62 lg:translate-x-0 ${open ? 'visible shadow-2xl' : 'invisible -translate-x-full'}`}>
      <div className="mb-3 flex items-center">
        <Logo />
        <button type="button" onClick={onClose} aria-label="Close" className="ml-auto grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl lg:hidden"><Icon name="close" /></button>
      </div>
      <nav id="main-menu" aria-label="Main menu">
        <MenuLink to="/" icon="home">Dashboard</MenuLink>
        <MenuLink to="/approvals" icon="check" count={data?.approvals} countLabel="waiting">Approvals</MenuLink>
        <MenuLink to="/tickets" icon="chat" count={data?.tickets} countLabel="need a reply">Tickets</MenuLink>
        <MenuLink to="/parcels" icon="box">Parcels</MenuLink>
        <MenuLink to="/cases" icon="clock">Late parcels</MenuLink>
        <MenuLink to="/customers" icon="people">Customers</MenuLink>
        {user.role === 'admin' && <MenuLink to="/add-orders" icon="plus">Add many parcels</MenuLink>}
        <MenuLink to="/incidents" icon="cloud">Incidents</MenuLink>
        <hr className="mx-2 my-3 border-(--side-line)" />
        <MenuLink to="/results" icon="chart">Results</MenuLink>
        <MenuLink to="/settings" icon="gear">Settings</MenuLink>
        {user.role === 'admin' && <MenuLink to="/staff" icon="badge">Staff</MenuLink>}
        <MenuLink to="/status" icon="pulse" count={data?.problems} countLabel="kinds of problem">Status</MenuLink>
      </nav>
      <div className="mt-auto flex items-center gap-2 pt-4">
        <Link to="/account" className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-2 text-sm">
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-tint font-semibold text-link">{initials(user.name)}</span>
          <span className="min-w-0"><span className="block truncate font-semibold">{user.name}</span>{user.role === 'admin' ? 'Admin' : 'Staff'}</span>
        </Link>
        <button type="button" onClick={onLeave} aria-label="Log out" title="Log out" className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl"><Icon name="out" /></button>
      </div>
    </div>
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
  const closeMenu = useCallback(() => {
    setMenuPage(null);
    menuButton.current?.focus();
  }, []);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const closeOnEscape = (event) => event.key === 'Escape' && closeMenu();
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [menuOpen, closeMenu]);

  async function leave() {
    try {
      await logout();
      setUser(null);
    } catch {
      window.alert('You are still logged in, because the server could not be reached. Please try again.');
    }
  }

  const waiting = (data?.approvals ?? 0) + (data?.tickets ?? 0) + (data?.problems ?? 0);
  const label = menuOpen ? 'Close menu' : waiting > 0 ? `Menu, ${waiting} waiting` : 'Menu';
  return (
    <div className={`min-h-screen ${user ? 'lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]' : ''}`}>
      {user && <Side user={user} data={data} open={menuOpen} onClose={closeMenu} onLeave={leave} />}
      {menuOpen && <div aria-hidden="true" onClick={closeMenu} className="fixed inset-0 z-30 bg-black/50 lg:hidden" />}
      <div className="min-w-0">
        {/* Below 1024 px the name, the theme and the menu button are one grid row, so none can drop to a second line. */}
        <header className="mx-auto grid max-w-[85rem] grid-cols-[minmax(0,auto)_auto_1fr] items-center gap-x-2 gap-y-3 px-4 py-4 sm:gap-x-3 sm:px-6 lg:flex lg:px-9">
          <div className={`min-w-0 ${user ? 'lg:hidden' : ''}`}><Logo small /></div>
          {user && <Search />}
          <div className="lg:ml-auto"><LookSwitch /></div>
          {user && (
            <button ref={menuButton} type="button" onClick={() => setMenuPage(menuOpen ? null : pageKey)} aria-label={label} aria-expanded={menuOpen} aria-controls="main-menu" className="relative grid size-11 cursor-pointer justify-self-end place-items-center rounded-2xl border border-line bg-card hover:border-brand lg:hidden">
              <Icon name="menu" />
              {waiting > 0 && <span aria-hidden="true" className="absolute -top-1.5 -right-1.5 min-w-5 rounded-full bg-brand px-1 text-center text-xs leading-5 font-semibold text-on-brand">{waiting}</span>}
            </button>
          )}
        </header>
        <main className="mx-auto max-w-[85rem] px-4 pt-1 pb-10 wrap-anywhere sm:px-6 lg:px-9">
          {data?.offSwitch && (
            <p className="mb-4 rounded-2xl border border-bad bg-bad-soft px-4 py-2 text-sm text-bad">
              The agent is switched off, so it sends nothing to customers. Approved messages wait until it is switched on in <Link to="/settings" className="underline">Settings</Link>.
            </p>
          )}
          <EmailNotice mode={data?.emailMode} />
          <WaitingContext value={{ data, reload }}>
            <Outlet />
          </WaitingContext>
        </main>
      </div>
    </div>
  );
}
