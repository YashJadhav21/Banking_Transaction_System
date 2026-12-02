import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { basicHeader, checkLogin, setCredentials, setUnauthorizedHandler } from './api';
import { Message } from './components/Feedback';
import type { StaffUser } from './types';

/**
 * Who is logged in. The credentials are kept in sessionStorage, so a page reload keeps
 * the user logged in, and closing the browser tab logs them out.
 */
interface AuthState {
  user: StaffUser | null;
  /** Message shown on the login page, e.g. after the session ended. */
  notice: string | null;
  login: (username: string, password: string) => Promise<void>;
  logout: (notice?: string) => void;
}

const AuthContext = createContext<AuthState | null>(null);
const STORAGE_KEY = 'banking-console-session';

interface SavedSession {
  header: string;
  user: StaffUser;
}

function loadSession(): SavedSession | null {
  try {
    const saved = sessionStorage.getItem(STORAGE_KEY);
    return saved ? (JSON.parse(saved) as SavedSession) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SavedSession | null>(() => {
    const saved = loadSession();
    setCredentials(saved?.header ?? null);   // before the first page loads data
    return saved;
  });
  const [notice, setNotice] = useState<string | null>(null);

  const logout = useCallback((message?: string) => {
    setCredentials(null);
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // storage unavailable: nothing to remove
    }
    setSession(null);
    setNotice(message ?? null);
  }, []);

  // Any 401 from the server (e.g. the password was changed) ends the session.
  useEffect(() => {
    setUnauthorizedHandler(() => logout('Your session has ended. Please log in again.'));
  }, [logout]);

  const login = useCallback(async (username: string, password: string) => {
    const header = basicHeader(username.trim(), password);
    const user = await checkLogin(header);   // throws on a wrong login
    const next = { header, user };
    setCredentials(header);
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // storage unavailable: the login still works until the page is reloaded
    }
    setNotice(null);
    setSession(next);
  }, []);

  return (
    <AuthContext.Provider value={{ user: session?.user ?? null, notice, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth must be used inside <AuthProvider>');
  return auth;
}

/** Shows the page only to a logged-in user; otherwise goes to the login page and comes back afterwards. */
export function RequireLogin({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  return <>{children}</>;
}

/**
 * Shows the page only to a supervisor (branch manager); a teller sees a short notice.
 * This only hides the page: the server refuses the same data to tellers (HTTP 403).
 */
export function RequireSupervisor({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (user?.role !== 'SUPERVISOR') {
    return (
      <Message tone="warning">
        <strong>Supervisors only.</strong> Management reports are available to supervisors.
        Ask your branch manager if you need one of them.
      </Message>
    );
  }
  return <>{children}</>;
}
