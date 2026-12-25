import { useEffect, useState } from 'react';
import { getMe } from '../api/auth.js';
import { api } from '../api/client.js';
import { AuthContext } from './auth.js';

export default function AuthProvider({ children }) {
  const [user, setUser] = useState();

  useEffect(() => {
    // A login that has ended shows up as a 401 on any request.
    const watch = api.interceptors.response.use(undefined, (error) => {
      if (error.response?.status === 401) setUser(null);
      return Promise.reject(error);
    });
    getMe().then(setUser, () => setUser(null));
    return () => api.interceptors.response.eject(watch);
  }, []);

  return <AuthContext value={{ user, setUser }}>{children}</AuthContext>;
}
