import { Outlet } from 'react-router';
import { useAuth } from '../context/auth.js';

// Use inside RequireLogin. The server checks this too.
export default function RequireAdmin() {
  return useAuth().user.role === 'admin' ? <Outlet /> : <p>Only admins can open this page.</p>;
}
