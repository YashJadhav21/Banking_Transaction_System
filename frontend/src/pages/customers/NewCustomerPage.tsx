import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { customers } from '../../api';
import { ErrorMessage, Message } from '../../components/Feedback';
import { PageHeader } from '../../components/PageHeader';
import { Panel } from '../../components/Panel';
import type { Customer } from '../../types';

// The same rules the backend checks (NewCustomerRequest), so most mistakes are caught before sending.
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PHONE = /^[+0-9][0-9 -]{6,19}$/;

/** Checks the form. Returns one message per problem (an empty list means valid). */
export function validateCustomer(fullName: string, email: string, phone: string): string[] {
  const problems: string[] = [];
  if (!fullName.trim()) problems.push('Full name is required.');
  else if (fullName.trim().length > 100) problems.push('Full name must be at most 100 characters.');
  if (!email.trim()) problems.push('E-mail address is required.');
  else if (!EMAIL.test(email.trim())) problems.push('E-mail address is not valid.');
  if (phone.trim() && !PHONE.test(phone.trim())) {
    problems.push('Phone number may contain only digits, spaces, "-" and a leading "+".');
  }
  return problems;
}

/** Registers a new customer. After saving, offers to open their first account. */
export function NewCustomerPage() {
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<Customer | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found = validateCustomer(fullName, email, phone);
    setProblems(found);
    setError(null);
    if (found.length) return;

    setBusy(true);
    try {
      setCreated(await customers.create({
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
      }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setFullName('');
    setEmail('');
    setPhone('');
    setCreated(null);
  }

  return (
    <>
      <PageHeader
        title="New customer"
        description="Register a customer. Accounts are opened for a registered customer."
        breadcrumb={[{ label: 'Customers', to: '/customers' }, { label: 'New customer' }]}
      />

      {created ? (
        <Panel title="Customer registered">
          <Message tone="success">
            <strong>{created.fullName}</strong> has been registered with customer ID{' '}
            <span className="mono">{created.customerId}</span>.
          </Message>
          <div className="form-actions">
            <button className="primary" onClick={() => navigate(`/accounts/open?customer=${created.customerId}`)}>
              Open an account
            </button>
            <button onClick={() => navigate(`/customers/${created.customerId}`)}>View profile</button>
            <button onClick={reset}>Register another customer</button>
          </div>
        </Panel>
      ) : (
        <Panel title="Customer details" subtitle="fields marked * are required">
          <form onSubmit={submit} noValidate style={{ maxWidth: 720 }}>
            {problems.length > 0 && (
              <Message tone="error">
                Please correct the following:
                <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                  {problems.map((p) => <li key={p}>{p}</li>)}
                </ul>
              </Message>
            )}
            {error && <ErrorMessage error={error} />}
            <div className="form-grid">
              <div className="field span-2">
                <label htmlFor="fullName">Full name<span className="required">*</span></label>
                <input id="fullName" type="text" value={fullName} maxLength={100} autoFocus
                       onChange={(e) => setFullName(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="email">E-mail address<span className="required">*</span></label>
                <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                <span className="hint">Must be unique: one customer per e-mail address.</span>
              </div>
              <div className="field">
                <label htmlFor="phone">Phone number</label>
                <input id="phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)}
                       placeholder="+91 98200 12345" />
              </div>
            </div>
            <div className="form-actions">
              <button type="submit" className="primary" disabled={busy}>
                {busy ? 'Saving…' : 'Register customer'}
              </button>
              <Link to="/customers" className="button">Cancel</Link>
            </div>
          </form>
        </Panel>
      )}
    </>
  );
}
