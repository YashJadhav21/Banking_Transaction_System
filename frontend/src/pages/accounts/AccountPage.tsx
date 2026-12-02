import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { accounts } from '../../api';
import { useAuth } from '../../auth';
import { downloadCsv } from '../../csv';
import { DataTable } from '../../components/DataTable';
import { ErrorMessage, Loading, Message } from '../../components/Feedback';
import { Modal } from '../../components/Modal';
import { PageHeader } from '../../components/PageHeader';
import { Panel } from '../../components/Panel';
import { StatusBadge } from '../../components/StatusBadge';
import { Tabs } from '../../components/Tabs';
import { TransactionTable } from '../../components/TransactionTable';
import { daysAgo, formatChannel, formatCode, formatDate, formatDateTime, formatMoney, isoDate } from '../../format';
import { ACCOUNT_STATUSES, type Account, type AccountStatement, type AccountStatus } from '../../types';
import { useApi } from '../../useApi';

type TabKey = 'transactions' | 'statement' | 'status';

/** One account: summary, quick actions, recent transactions, statement and status history. */
export function AccountPage() {
  const accountId = useParams().accountId ?? '';
  const navigate = useNavigate();
  const { user } = useAuth();
  const [tab, setTab] = useState<TabKey>('transactions');
  const [changingStatus, setChangingStatus] = useState(false);

  const account = useApi(() => accounts.lookup(accountId), [accountId]);
  const history = useApi(() => accounts.history(accountId, 25), [accountId]);
  const statusHistory = useApi(() => accounts.statusHistory(accountId), [accountId]);

  const crumbs = [{ label: 'Accounts', to: '/accounts' }, { label: accountId }];

  if (account.error) {
    return (
      <>
        <PageHeader title="Account" breadcrumb={crumbs} />
        <ErrorMessage error={account.error} onRetry={account.reload} />
      </>
    );
  }
  if (account.loading && !account.data) return <Loading />;
  if (!account.data) {
    return (
      <>
        <PageHeader title="Account not found" breadcrumb={crumbs} />
        <Message tone="warning">There is no account with number <span className="mono">{accountId}</span>.</Message>
        <Link to="/accounts">Back to account search</Link>
      </>
    );
  }

  const a = account.data;
  const active = a.status === 'ACTIVE';
  const post = (type: string) => navigate(`/transactions/post?type=${type}&account=${a.accountId}`);

  function statusChanged() {
    setChangingStatus(false);
    account.reload();
    statusHistory.reload();
  }

  return (
    <>
      <PageHeader
        title="Account details"
        breadcrumb={crumbs}
        actions={
          <>
            <button disabled={!active} onClick={() => post('DEPOSIT')}>Deposit</button>
            <button disabled={!active} onClick={() => post('WITHDRAWAL')}>Withdraw</button>
            <button disabled={!active} onClick={() => post('TRANSFER')}>Transfer</button>
            {user?.role === 'SUPERVISOR' && a.status !== 'CLOSED' && (
              <button onClick={() => setChangingStatus(true)}>Change status</button>
            )}
          </>
        }
      />

      <div className="summary-card">
        <div className="summary-main">
          <h2 className="mono">{a.accountId}</h2>
          <div className="summary-meta">
            <span>Holder <Link to={`/customers/${a.customerId}`}><strong>{a.customerName}</strong></Link></span>
            <span>Customer ID <span className="mono">{a.customerId}</span></span>
            <span>{formatCode(a.accountType)} account</span>
            <span>Branch Head Office (0001)</span>
          </div>
        </div>
        <div className="summary-figure">
          <div className="label">Status</div>
          <div style={{ marginTop: 6 }}><StatusBadge status={a.status} /></div>
        </div>
        <div className="summary-figure">
          <div className="label">Available balance</div>
          <div className="value">{formatMoney(a.balance)}</div>
        </div>
      </div>

      {!active && (
        <Message tone="warning">
          This account is {a.status.toLowerCase()}. Deposits, withdrawals and transfers are not allowed on it.
        </Message>
      )}

      <Panel flush>
        <Tabs<TabKey>
          tabs={[
            { key: 'transactions', label: 'Recent transactions' },
            { key: 'statement', label: 'Account statement' },
            { key: 'status', label: 'Status history' },
          ]}
          active={tab}
          onChange={setTab}
        />

        {tab === 'transactions' && (
          <>
            {history.error && <div style={{ padding: 14 }}><ErrorMessage error={history.error} onRetry={history.reload} /></div>}
            {history.loading && !history.data && <Loading />}
            {history.data && <TransactionTable rows={history.data} emptyText="No transactions on this account yet." />}
            <div className="pagination">
              <span>Latest 25 transactions, including rejected and failed attempts.</span>
              <Link to={`/transactions?account=${a.accountId}`}>All transactions of this account</Link>
            </div>
          </>
        )}

        {tab === 'statement' && <StatementTab accountId={a.accountId} />}

        {tab === 'status' && (
          <>
            {statusHistory.error && <div style={{ padding: 14 }}><ErrorMessage error={statusHistory.error} /></div>}
            {statusHistory.data && (
              <DataTable
                columns={[
                  { header: 'Changed at', cell: (s) => formatDateTime(s.changedAt) },
                  { header: 'From', cell: (s) => <StatusBadge status={s.oldStatus} /> },
                  { header: 'To', cell: (s) => <StatusBadge status={s.newStatus} /> },
                  { header: 'Reason', wrap: true, cell: (s) => s.reason },
                  { header: 'Changed by', cell: (s) => s.changedBy },
                ]}
                rows={statusHistory.data}
                rowKey={(s) => s.changedAt + s.newStatus}
                emptyText="The status of this account has never been changed."
              />
            )}
          </>
        )}
      </Panel>

      {changingStatus && (
        <StatusChangeDialog account={a} onClose={() => setChangingStatus(false)} onChanged={statusChanged} />
      )}
    </>
  );
}

// ---- Statement ----------------------------------------------------------------

const PRESETS = [
  { label: 'Last 7 days', days: 6 },
  { label: 'Last 30 days', days: 29 },
  { label: 'Last 90 days', days: 89 },
];

/**
 * Statement for a date range: opening balance, every successful movement with its running
 * balance, and the closing balance. Can be printed or downloaded as CSV.
 */
function StatementTab({ accountId }: { accountId: string }) {
  const [from, setFrom] = useState(daysAgo(29));
  const [to, setTo] = useState(isoDate(new Date()));
  const [range, setRange] = useState({ from, to });   // the range last requested

  const statement = useApi(() => accounts.statement(accountId, range.from, range.to), [accountId, range]);

  function preset(days: number) {
    const next = { from: daysAgo(days), to: isoDate(new Date()) };
    setFrom(next.from);
    setTo(next.to);
    setRange(next);
  }

  return (
    <>
      <div className="toolbar">
        <div className="field">
          <label htmlFor="from">From date</label>
          <input id="from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="to">To date</label>
          <input id="to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </div>
        <button className="primary" onClick={() => setRange({ from, to })}>Generate</button>
        {PRESETS.map((p) => <button key={p.days} onClick={() => preset(p.days)}>{p.label}</button>)}
        <div style={{ flex: 1 }} />
        {statement.data && (
          <>
            <button onClick={() => window.print()}>Print</button>
            <button onClick={() => exportStatement(statement.data!)}>Export CSV</button>
          </>
        )}
      </div>

      {statement.error && <div style={{ padding: 14 }}><ErrorMessage error={statement.error} /></div>}
      {statement.loading && !statement.data && <Loading />}
      {statement.data && <StatementDocument statement={statement.data} />}
    </>
  );
}

function StatementDocument({ statement: s }: { statement: AccountStatement }) {
  return (
    <div className="document">
      <div className="document-head">
        <div>
          <div className="doc-bank">TPS Core Banking · Head Office (0001)</div>
          <h2>Statement of account</h2>
          <div className="muted">{formatDate(s.fromDate)} to {formatDate(s.toDate)}</div>
        </div>
        <dl className="details compact" style={{ gridTemplateColumns: '120px auto' }}>
          <dt>Account</dt><dd className="mono">{s.accountId}</dd>
          <dt>Holder</dt><dd>{s.customerName}</dd>
          <dt>Type / status</dt><dd>{formatCode(s.accountType)} · {formatCode(s.status)}</dd>
        </dl>
      </div>

      <div className="totals-row">
        <div><div className="label">Opening balance</div><div className="value">{formatMoney(s.openingBalance)}</div></div>
        <div><div className="label">Total credits</div><div className="value amount-credit">{formatMoney(s.totalCredits)}</div></div>
        <div><div className="label">Total debits</div><div className="value amount-debit">{formatMoney(s.totalDebits)}</div></div>
        <div><div className="label">Closing balance</div><div className="value">{formatMoney(s.closingBalance)}</div></div>
      </div>

      <DataTable
        columns={[
          { header: 'Date / time', cell: (l) => formatDateTime(l.postedAt) },
          { header: 'Reference', cell: (l) => <span className="mono">{l.transactionId}</span> },
          { header: 'Description', cell: (l) => l.description },
          { header: 'Channel', cell: (l) => formatChannel(l.channel) },
          { header: 'Debit', numeric: true, cell: (l) => (l.debit === null ? '' : formatMoney(l.debit)) },
          { header: 'Credit', numeric: true, cell: (l) => (l.credit === null ? '' : formatMoney(l.credit)) },
          { header: 'Balance', numeric: true, cell: (l) => formatMoney(l.balance) },
        ]}
        rows={s.lines}
        rowKey={(l) => l.transactionId}
        emptyText="No transactions were posted in this period."
      />
      <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>
        Only successful transactions are shown. Rejected and failed attempts do not change the balance and
        can be seen under Recent transactions. Generated {formatDateTime(new Date().toISOString())}.
      </p>
    </div>
  );
}

function exportStatement(s: AccountStatement) {
  downloadCsv(
    `statement-${s.accountId}-${s.fromDate}-to-${s.toDate}.csv`,
    ['Posted at', 'Reference', 'Description', 'Channel', 'Debit', 'Credit', 'Balance'],
    [
      ['', '', 'Opening balance', '', '', '', s.openingBalance],
      ...s.lines.map((l) => [l.postedAt, l.transactionId, l.description, l.channel, l.debit, l.credit, l.balance]),
      ['', '', 'Closing balance', '', s.totalDebits, s.totalCredits, s.closingBalance],
    ],
  );
}

// ---- Status change (supervisor only) ----------------------------------------------

function StatusChangeDialog({ account, onClose, onChanged }: {
  account: Account;
  onClose: () => void;
  onChanged: () => void;
}) {
  const choices = ACCOUNT_STATUSES.filter((s) => s !== account.status);
  const [status, setStatus] = useState<AccountStatus>(choices[0]);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!reason.trim()) {
      setError('Enter the reason for the change. It is kept in the status history.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await accounts.changeStatus(account.accountId, status, reason.trim());
      onChanged();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`Change status of ${account.accountId}`}
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose}>Cancel</button>
          <button className={status === 'CLOSED' ? 'danger' : 'primary'} disabled={busy} onClick={save}>
            {busy ? 'Saving…' : `Set to ${formatCode(status)}`}
          </button>
        </>
      }
    >
      {error && <ErrorMessage error={error} />}
      <dl className="details compact" style={{ marginBottom: 14 }}>
        <dt>Current status</dt><dd><StatusBadge status={account.status} /></dd>
        <dt>Balance</dt><dd>{formatMoney(account.balance)}</dd>
      </dl>
      <div className="field">
        <label htmlFor="new-status">New status<span className="required">*</span></label>
        <select id="new-status" value={status} onChange={(e) => setStatus(e.target.value as AccountStatus)}>
          {choices.map((s) => <option key={s} value={s}>{formatCode(s)}</option>)}
        </select>
      </div>
      <div className="field" style={{ marginTop: 12 }}>
        <label htmlFor="reason">Reason<span className="required">*</span></label>
        <textarea id="reason" rows={3} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Customer request, KYC documents pending" />
        <span className="hint">{reason.length}/200</span>
      </div>
      {status === 'CLOSED' && (
        <Message tone="warning">Closing is permanent. An account can only be closed when its balance is zero.</Message>
      )}
    </Modal>
  );
}
