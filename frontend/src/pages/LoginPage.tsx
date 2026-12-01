import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../auth';
import { ErrorMessage, Message } from '../components/Feedback';

/** Staff login. After logging in, the user returns to the page they first asked for. */
export function LoginPage() {
  const { user, login, notice } = useAuth();
  const location = useLocation();
  const returnTo = (location.state as { from?: string } | null)?.from ?? '/';

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (user) {
    return <Navigate to={returnTo} replace />;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!username.trim() || !password) {
      setError('Enter your username and password.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await login(username, password);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <aside className="login-aside">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <svg width="34" height="34" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="4" fill="#ffffff" />
            <path d="M6 13 16 7l10 6v2H6z M8 17h3v7H8z M14.5 17h3v7h-3z M21 17h3v7h-3z M6 25h20v2H6z" fill="#16325a" />
          </svg>
          <div>
            <div style={{ fontWeight: 700, fontSize: 16 }}>TPS Core Banking</div>
            <div style={{ fontSize: 12, opacity: 0.75 }}>Transaction Processing System</div>
          </div>
        </div>
        <div>
          <h1>Branch operations console</h1>
          <p>Post deposits, withdrawals and fund transfers, manage customers and accounts, and investigate exceptions with a complete audit trail.</p>
          <ul>
            <li>Every transaction is validated, locked and committed atomically</li>
            <li>Duplicate references never move money twice</li>
            <li>Every success, rejection and failure has a recorded reason</li>
          </ul>
        </div>
        <div style={{ fontSize: 12, opacity: 0.7 }}>Authorised bank staff only. All activity is logged.</div>
      </aside>

      <main className="login-main">
        <div className="login-card">
          <h2>Sign in</h2>
          <p className="muted" style={{ margin: '4px 0 0' }}>Use your staff credentials.</p>

          <form onSubmit={submit} noValidate>
            {notice && <Message tone="info">{notice}</Message>}
            {error && <ErrorMessage error={error} />}
            <div className="field">
              <label htmlFor="username">Username</label>
              <input id="username" type="text" autoComplete="username" autoFocus
                     value={username} onChange={(e) => setUsername(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="password">Password</label>
              <input id="password" type="password" autoComplete="current-password"
                     value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <button type="submit" className="primary" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <div className="demo-logins">
            Demo logins for evaluation
            <table>
              <tbody>
                <tr><td>Teller</td><td className="mono">teller / Teller@123</td></tr>
                <tr><td>Supervisor</td><td className="mono">supervisor / Super@123</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  );
}
