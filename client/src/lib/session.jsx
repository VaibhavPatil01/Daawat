import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, auth } from './api';

const SessionContext = createContext(null);
const signedOut = { loading: false, user: null, restaurant: null };

export function SessionProvider({ children }) {
  const [state, setState] = useState(() => (auth.token ? { ...signedOut, loading: true } : signedOut));

  useEffect(() => {
    if (!auth.token) return;
    api('/auth/me')
      .then((d) => setState({ loading: false, user: d.user, restaurant: d.restaurant }))
      .catch(() => { auth.set(null); setState(signedOut); });
  }, []);

  useEffect(() => {
    const onExpired = () => { auth.set(null); setState(signedOut); };
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, []);

  const login = useCallback((d) => { auth.set(d.token); setState({ loading: false, user: d.user, restaurant: d.restaurant }); }, []);
  const logout = useCallback(() => { auth.set(null); setState(signedOut); }, []);
  const setRestaurant = useCallback((restaurant) => setState((s) => ({ ...s, restaurant })), []);

  return <SessionContext.Provider value={{ ...state, login, logout, setRestaurant }}>{children}</SessionContext.Provider>;
}

export const useSession = () => useContext(SessionContext);
