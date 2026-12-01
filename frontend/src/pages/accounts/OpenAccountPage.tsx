import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { accounts, customers } from '../../api';
import { ErrorMessage, Message } from '../../components/Feedback';
import { PageHeader } from '../../components/PageHeader';
import { Panel } from '../../components/Panel';
import { amountInWords, formatMoney } from '../../format';
import type { OpenAccountResult } from '../../types';
import { useApi } from '../../useApi';

type AccountType = 'SAVINGS' | 'CURRENT';

/**
 * Opens an account for a registered customer, with an optional opening deposit.
 * "?customer=12" (from the customer profile) fills in the customer.
 */
export function OpenAccountPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [customerText, setCustomerText] = useState(params.get('customer') ?? '');
  const [accountType, setAccountType] = useState<AccountType>('SAVINGS');
  const [deposit, setDeposit] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState<OpenAccountResult | null>(null);

  // Look the customer up as soon as a number is entered, so the teller sees whose account they open.
  const customerId = /^\d+$/.test(customerText.trim()) ? Number(customerText.trim()) : null;
  const customer = useApi(
    () => (customerId === null ? Promise.resolve(null) : customers.profile(customerId)),
    [customerId],
  );

  const depositAmount = deposit.trim() === '' ? 0 : Number(deposit);
  const depositValid = Number.isFinite(depositAmount) && depositAmount >= 0 && /^\d*(\.\d{0,2})?$/.test(deposit.trim());

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!customer.data) {
      setError('Enter the ID of a registered customer.');
      return;
    }
    if (!depositValid) {
      setError('Opening deposit must be zero or a positive amount with at most two decimals.');
      return;
    }
    setBusy(true);
    try {
      setOpened(await accounts.open({
        customerId: customer.data.customer.customerId,
        accountType,
        initialDeposit: depositAmount,
      }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (opened) {
    const depositFailed = opened.openingDeposit !== null && opened.openingDeposit.status !== 'SUCCESS';
    return (
      <>
        <PageHeader title="Open account" breadcrumb={[{ label: 'Accounts', to: '/accounts' }, { label: 'Open account' }]} />
        <Panel title="Account opened">
          <Message tone="success">
            Account <strong className="mono">{opened.account.accountId}</strong> ({opened.account.accountType.toLowerCase()})
            has been opened. Current balance {formatMoney(opened.account.balance)}.
          </Message>
          {opened.openingDeposit && !depositFailed && (
            <p className="muted">Opening deposit posted with reference <span className="mono">{opened.openingDeposit.transactionId}</span>.</p>
          )}
          {depositFailed && (
            <Message tone="warning">
              The account was opened, but the opening deposit was not posted: {opened.openingDeposit?.message}
            </Message>
          )}
          <div className="form-actions">
            <button className="primary" onClick={() => navigate(`/accounts/${opened.account.accountId}`)}>View account</button>
            <button onClick={() => navigate(`/customers/${opened.account.customerId}`)}>Customer profile</button>
            <button onClick={() => { setOpened(null); setDeposit(''); }}>Open another account</button>
          </div>
        </Panel>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Open account"
        description="Open a savings or current account for a registered customer."
        breadcrumb={[{ label: 'Accounts', to: '/accounts' }, { label: 'Open account' }]}
      />

      <Panel title="Account opening form" subtitle="fields marked * are required">
        <form onSubmit={submit} noValidate style={{ maxWidth: 720 }}>
          {error && <ErrorMessage error={error} />}
          <div className="form-grid">
            <div className="field">
              <label htmlFor="customerId">Customer ID<span className="required">*</span></label>
              <input id="customerId" type="text" className="mono" value={customerText}
                     onChange={(e) => setCustomerText(e.target.value)} autoFocus />
              {customerId === null && <span className="hint">Not sure? <Link to="/customers">Search customers</Link></span>}
              {customerId !== null && customer.loading && <span className="hint">Looking up customer…</span>}
              {customerId !== null && customer.error && <span className="hint error">{customer.error === 'Not found' ? 'No customer with this ID' : customer.error}</span>}
              {customer.data && (
                <span className="hint ok">
                  {customer.data.customer.fullName} · {customer.data.accounts.length} existing account(s)
                </span>
              )}
            </div>
            <div className="field">
              <label>Account type<span className="required">*</span></label>
              <div className="radio-row">
                {(['SAVINGS', 'CURRENT'] as AccountType[]).map((type) => (
                  <label key={type}>
                    <input type="radio" name="accountType" checked={accountType === type} onChange={() => setAccountType(type)} />
                    {type === 'SAVINGS' ? 'Savings' : 'Current'}
                  </label>
                ))}
              </div>
            </div>
            <div className="field">
              <label htmlFor="deposit">Opening deposit (₹)</label>
              <input id="deposit" type="text" inputMode="decimal" className="right" value={deposit}
                     onChange={(e) => setDeposit(e.target.value)} placeholder="0.00" />
              {deposit.trim() !== '' && depositValid && depositAmount > 0 && (
                <span className="hint">{amountInWords(depositAmount)}</span>
              )}
              {deposit.trim() !== '' && !depositValid && <span className="hint error">Enter a valid amount</span>}
            </div>
          </div>
          <Message tone="info">
            The account number is assigned by the system. An opening deposit is posted as a normal branch deposit,
            so it appears in the account statement and audit trail.
          </Message>
          <div className="form-actions">
            <button type="submit" className="primary" disabled={busy}>{busy ? 'Opening…' : 'Open account'}</button>
            <Link to="/accounts" className="button">Cancel</Link>
          </div>
        </form>
      </Panel>
    </>
  );
}
