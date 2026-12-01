import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { reports } from '../../api';
import { DailyAmountChart, SimpleBarChart } from '../../components/Charts';
import { downloadCsv } from '../../csv';
import { DataTable } from '../../components/DataTable';
import { ErrorMessage, Loading, Message } from '../../components/Feedback';
import { PageHeader } from '../../components/PageHeader';
import { Panel } from '../../components/Panel';
import { StatusBadge } from '../../components/StatusBadge';
import { daysAgo, formatCode, formatDate, formatDateTime, formatMoney, formatNumber, isoDate } from '../../format';
import { useApi } from '../../useApi';

const TITLES: Record<string, { title: string; description: string }> = {
  'top-accounts': {
    title: 'Top accounts by volume',
    description: 'Accounts that moved the most money (successful debits and credits).',
  },
  failures: {
    title: 'Failures by reason',
    description: 'Rejected and failed transactions grouped by status and reason.',
  },
  'daily-amounts': {
    title: 'Daily amount by type',
    description: 'Total successful amount per day for deposits, withdrawals and transfers.',
  },
  'busy-accounts': {
    title: 'Accounts above N transactions',
    description: 'Accounts that took part in more than a chosen number of transactions.',
  },
  'customer-history': {
    title: 'Customer transaction history',
    description: 'Every transaction on any account of one customer, newest first.',
  },
};

/** The five management reports. Each runs one SQL query from db/reports/reports.sql on the server. */
export function ReportPage() {
  const report = useParams().report ?? '';
  const info = TITLES[report];
  if (!info) {
    return (
      <>
        <PageHeader title="Report not found" breadcrumb={[{ label: 'Reports' }]} />
        <Link to="/reports/top-accounts">Open the reports list</Link>
      </>
    );
  }
  return (
    <>
      <PageHeader title={info.title} description={info.description}
                  breadcrumb={[{ label: 'Reports', to: '/reports' }, { label: info.title }]} />
      {report === 'top-accounts' && <TopAccountsReport />}
      {report === 'failures' && <FailuresReport />}
      {report === 'daily-amounts' && <DailyAmountsReport />}
      {report === 'busy-accounts' && <BusyAccountsReport />}
      {report === 'customer-history' && <CustomerHistoryReport />}
    </>
  );
}

/** Parameter bar above a report: inputs, Run, and Export CSV. */
function Parameters({ children, onRun, onExport }: { children?: ReactNode; onRun?: () => void; onExport?: () => void }) {
  return (
    <div className="toolbar">
      {children}
      {onRun && <button className="primary" onClick={onRun}>Run report</button>}
      <div style={{ flex: 1 }} />
      <button disabled={!onExport} onClick={onExport}>Export CSV</button>
      <button onClick={() => window.print()}>Print</button>
    </div>
  );
}

function Status({ loading, error, reload }: { loading: boolean; error: string | null; reload: () => void }) {
  if (error) return <div style={{ padding: 14 }}><ErrorMessage error={error} onRetry={reload} /></div>;
  return loading ? <Loading /> : null;
}

// ---- 1. Top accounts ------------------------------------------------------------

function TopAccountsReport() {
  const navigate = useNavigate();
  const [limit, setLimit] = useState(10);
  const [applied, setApplied] = useState(10);
  const result = useApi(() => reports.topAccounts(applied), [applied]);
  const rows = result.data ?? [];

  return (
    <>
      <Panel flush>
        <Parameters
          onRun={() => setApplied(Math.min(100, Math.max(1, limit)))}
          onExport={rows.length ? () => downloadCsv('top-accounts.csv', ['Rank', 'Account', 'Customer', 'Transactions', 'Total volume'],
            rows.map((r, i) => [i + 1, r.accountId, r.customerName, r.transactionCount, r.totalVolume])) : undefined}
        >
          <div className="field" style={{ width: 120 }}>
            <label htmlFor="limit">Number of accounts</label>
            <input id="limit" type="number" min={1} max={100} value={limit} onChange={(e) => setLimit(Number(e.target.value))} />
          </div>
        </Parameters>
        <Status loading={result.loading && !result.data} error={result.error} reload={result.reload} />
        {result.data && (
          <DataTable
            columns={[
              { header: 'Rank', numeric: true, cell: (r) => rows.indexOf(r) + 1 },
              { header: 'Account', cell: (r) => <span className="mono">{r.accountId}</span> },
              { header: 'Customer', cell: (r) => r.customerName },
              { header: 'Transactions', numeric: true, cell: (r) => formatNumber(r.transactionCount) },
              { header: 'Total volume', numeric: true, cell: (r) => formatMoney(r.totalVolume) },
            ]}
            rows={rows}
            rowKey={(r) => r.accountId}
            onRowClick={(r) => navigate(`/accounts/${r.accountId}`)}
            emptyText="No successful transactions yet."
          />
        )}
      </Panel>
      {rows.length > 0 && (
        <Panel title="Volume by account">
          <SimpleBarChart data={rows.map((r) => ({ label: r.accountId, value: r.totalVolume }))}
                          valueLabel="Volume" format={formatMoney} />
        </Panel>
      )}
    </>
  );
}

// ---- 2. Failures by reason ----------------------------------------------------------

function FailuresReport() {
  const navigate = useNavigate();
  const result = useApi(() => reports.failures(), []);
  const rows = result.data ?? [];
  return (
    <div className="grid main-side">
      <Panel flush>
        <Parameters
          onExport={rows.length ? () => downloadCsv('failures-by-reason.csv',
            ['Status', 'Reason', 'Transactions', '% of all failures', 'Attempted amount', 'First seen', 'Last seen'],
            rows.map((r) => [r.status, r.errorCategory, r.transactions, r.pctOfAllFailures, r.attemptedAmount, r.firstSeen, r.lastSeen])) : undefined}
        />
        <Status loading={result.loading && !result.data} error={result.error} reload={result.reload} />
        {result.data && (
          <DataTable
            columns={[
              { header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
              { header: 'Reason', cell: (r) => formatCode(r.errorCategory) },
              { header: 'Count', numeric: true, cell: (r) => formatNumber(r.transactions) },
              { header: 'Share', numeric: true, cell: (r) => `${formatNumber(r.pctOfAllFailures, 1)}%` },
              { header: 'Attempted amount', numeric: true, cell: (r) => formatMoney(r.attemptedAmount) },
              { header: 'Last seen', cell: (r) => formatDateTime(r.lastSeen) },
            ]}
            rows={rows}
            rowKey={(r) => `${r.status}-${r.errorCategory}`}
            onRowClick={(r) => navigate(`/exceptions?category=${r.errorCategory}`)}
            emptyText="No failures recorded."
          />
        )}
      </Panel>
      {rows.length > 0 && (
        <Panel title="Count by reason">
          <SimpleBarChart data={rows.map((r) => ({ label: formatCode(r.errorCategory), value: r.transactions }))}
                          valueLabel="Transactions" format={(v) => formatNumber(v)} />
        </Panel>
      )}
    </div>
  );
}

// ---- 3. Daily amount by type ----------------------------------------------------------

function DailyAmountsReport() {
  const [from, setFrom] = useState(daysAgo(29));
  const [to, setTo] = useState(isoDate(new Date()));
  const [range, setRange] = useState({ from, to });
  const result = useApi(() => reports.dailyAmounts(range.from, range.to), [range]);
  const rows = result.data ?? [];

  // One row per day with a column per type, for the chart and the table.
  const days = Array.from(new Set(rows.map((r) => r.day))).sort();
  const pivot = days.map((day) => {
    const amount = (type: string) => rows.find((r) => r.day === day && r.type === type)?.totalAmount ?? 0;
    const count = rows.filter((r) => r.day === day).reduce((sum, r) => sum + r.transactions, 0);
    return { day, DEPOSIT: amount('DEPOSIT'), WITHDRAWAL: amount('WITHDRAWAL'), TRANSFER: amount('TRANSFER'), count };
  });
  const sum = (key: 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER') => pivot.reduce((s, p) => s + p[key], 0);

  return (
    <>
      <Panel flush>
        <Parameters
          onRun={() => setRange({ from, to })}
          onExport={rows.length ? () => downloadCsv(`daily-amounts-${range.from}-to-${range.to}.csv`,
            ['Day', 'Type', 'Transactions', 'Total amount'],
            rows.map((r) => [r.day, r.type, r.transactions, r.totalAmount])) : undefined}
        >
          <div className="field">
            <label htmlFor="from">From date</label>
            <input id="from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="to">To date</label>
            <input id="to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
          </div>
        </Parameters>
        <Status loading={result.loading && !result.data} error={result.error} reload={result.reload} />
        {result.data && pivot.length > 0 && <div style={{ padding: 14 }}><DailyAmountChart data={pivot} /></div>}
      </Panel>

      {result.data && (
        <Panel title="Daily totals" flush>
          <DataTable
            columns={[
              { header: 'Day', cell: (p) => formatDate(p.day) },
              { header: 'Transactions', numeric: true, cell: (p) => formatNumber(p.count) },
              { header: 'Deposits', numeric: true, cell: (p) => formatMoney(p.DEPOSIT) },
              { header: 'Withdrawals', numeric: true, cell: (p) => formatMoney(p.WITHDRAWAL) },
              { header: 'Transfers', numeric: true, cell: (p) => formatMoney(p.TRANSFER) },
            ]}
            rows={[...pivot].reverse()}
            rowKey={(p) => p.day}
            emptyText="No successful transactions in this period."
            footer={pivot.length > 0 && (
              <tr>
                <td>Total</td>
                <td className="num">{formatNumber(pivot.reduce((s, p) => s + p.count, 0))}</td>
                <td className="num">{formatMoney(sum('DEPOSIT'))}</td>
                <td className="num">{formatMoney(sum('WITHDRAWAL'))}</td>
                <td className="num">{formatMoney(sum('TRANSFER'))}</td>
              </tr>
            )}
          />
        </Panel>
      )}
    </>
  );
}

// ---- 4. Accounts above N transactions -------------------------------------------------------

function BusyAccountsReport() {
  const navigate = useNavigate();
  const [min, setMin] = useState(10);
  const [applied, setApplied] = useState(10);
  const result = useApi(() => reports.busyAccounts(applied), [applied]);
  const rows = result.data ?? [];

  return (
    <Panel flush>
      <Parameters
        onRun={() => setApplied(Math.max(0, min))}
        onExport={rows.length ? () => downloadCsv(`accounts-above-${applied}-transactions.csv`,
          ['Account', 'Transactions', 'Successful'], rows.map((r) => [r.accountId, r.transactionCount, r.succeeded])) : undefined}
      >
        <div className="field" style={{ width: 160 }}>
          <label htmlFor="min">More than N transactions</label>
          <input id="min" type="number" min={0} value={min} onChange={(e) => setMin(Number(e.target.value))} />
        </div>
      </Parameters>
      <Status loading={result.loading && !result.data} error={result.error} reload={result.reload} />
      {result.data && (
        <>
          <DataTable
            columns={[
              { header: 'Account', cell: (r) => <span className="mono">{r.accountId}</span> },
              { header: 'Transactions', numeric: true, cell: (r) => formatNumber(r.transactionCount) },
              { header: 'Successful', numeric: true, cell: (r) => formatNumber(r.succeeded) },
              { header: 'Not successful', numeric: true, cell: (r) => formatNumber(r.transactionCount - r.succeeded) },
            ]}
            rows={rows}
            rowKey={(r) => r.accountId}
            onRowClick={(r) => navigate(`/accounts/${r.accountId}`)}
            emptyText={`No account has more than ${applied} transactions.`}
          />
          <div className="pagination"><span>{formatNumber(rows.length)} account(s) with more than {formatNumber(applied)} transactions.</span></div>
        </>
      )}
    </Panel>
  );
}

// ---- 5. Customer history ----------------------------------------------------------

function CustomerHistoryReport() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const applied = params.get('customer') ?? '';
  const [text, setText] = useState(applied);
  const customerId = /^\d+$/.test(applied) ? Number(applied) : null;

  const result = useApi(
    () => (customerId === null ? Promise.resolve(null) : reports.customerHistory(customerId, 500)),
    [customerId],
  );
  const rows = result.data ?? [];

  return (
    <Panel flush>
      <Parameters
        onRun={() => setParams(text.trim() ? { customer: text.trim() } : {})}
        onExport={rows.length ? () => downloadCsv(`customer-${customerId}-history.csv`,
          ['Date / time', 'Reference', 'Account', 'Type', 'Direction', 'Amount', 'Status', 'Reason'],
          rows.map((r) => [r.createdAt, r.transactionId, r.accountId, r.type, r.direction, r.amount, r.status, r.failureReason])) : undefined}
      >
        <div className="field" style={{ width: 140 }}>
          <label htmlFor="customer">Customer ID</label>
          <input id="customer" type="text" className="mono" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        {customerId !== null && <Link to={`/customers/${customerId}`} style={{ alignSelf: 'center' }}>Open profile</Link>}
      </Parameters>
      {customerId === null && <div style={{ padding: 14 }}><Message tone="info">Enter a customer ID and run the report.</Message></div>}
      <Status loading={result.loading && customerId !== null && !result.data} error={result.error} reload={result.reload} />
      {result.data && (
        <>
          <DataTable
            columns={[
              { header: 'Date / time', cell: (r) => formatDateTime(r.createdAt) },
              { header: 'Reference', cell: (r) => <span className="mono">{r.transactionId}</span> },
              { header: 'Account', cell: (r) => <span className="mono">{r.accountId}</span> },
              { header: 'Type', cell: (r) => formatCode(r.type) },
              { header: 'Debit', numeric: true, cell: (r) => (r.direction === 'DEBIT' ? formatMoney(r.amount) : '') },
              { header: 'Credit', numeric: true, cell: (r) => (r.direction === 'CREDIT' ? formatMoney(r.amount) : '') },
              { header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
              { header: 'Reason', wrap: true, cell: (r) => r.failureReason ?? '' },
            ]}
            rows={rows}
            rowKey={(r) => `${r.transactionId}-${r.accountId}-${r.direction}`}
            onRowClick={(r) => navigate(`/transactions/${encodeURIComponent(r.transactionId)}`)}
            emptyText="This customer has no transactions (or does not exist)."
          />
          <div className="pagination"><span>Latest {formatNumber(rows.length)} transaction line(s), up to 500.</span></div>
        </>
      )}
    </Panel>
  );
}
