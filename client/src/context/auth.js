import { createContext, use } from 'react';

export const AuthContext = createContext(null);

// { user, setUser }. user is undefined while loading and null when logged out.
export const useAuth = () => use(AuthContext);
