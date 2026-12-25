import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../context/auth.js';

export default function RequireLogin() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  if (user === undefined) return <p>Loading…</p>;
  return user ? <Outlet /> : <Navigate to="/login" replace state={{ from: pathname }} />;
}
