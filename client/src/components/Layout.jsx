import { Link, NavLink, Outlet } from 'react-router';
import { logout } from '../api/auth.js';
import { useAuth } from '../context/auth.js';

const navStyle = ({ isActive }) => (isActive ? 'font-medium text-brand' : 'text-slate-600 hover:text-brand');

export default function Layout() {
  const { user, setUser } = useAuth();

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
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-4">
          <Link to="/" className="text-lg font-semibold text-brand hover:text-brand-dark">
            Delivery Agent
          </Link>
          <nav className="flex gap-4">
            <NavLink to="/tickets" className={navStyle}>Tickets</NavLink>
            <NavLink to="/status" className={navStyle}>Status</NavLink>
          </nav>
          {user && (
            <div className="ml-auto flex items-center gap-4 text-sm">
              <span>{user.name}</span>
              <button type="button" onClick={leave} className="cursor-pointer text-brand underline">Log out</button>
            </div>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
