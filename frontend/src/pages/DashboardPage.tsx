import { Link, useNavigate } from 'react-router-dom';
import { reports, transactions } from '../api';
import { useAuth } from '../auth';
import { ChannelChart, DailyActivityChart, OutcomeChart } from '../components/Charts';
import { DataTable } from '../components/DataTable';
import { ErrorMessage, Loading } from '../components/Feedback';
import { KpiCard } from '../components/KpiCard';
import { PageHeader } from '../components/PageHeader';
import { Panel } from '../components/Panel';
import { TransactionTable } from '../components/TransactionTable';
import { formatCode, formatMoney, formatNumber } from '../format';
import { useApi } from '../useApi';

const DAYS = 30;

/** Home page: today's position, 30-day activity, outcomes, channels, latest transactions. */
export function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const overview = useApi(() => reports.overview(), []);
  const activity = useApi(() => reports.dailyActivity(DAYS), []);
  const channels = useApi(() => reports.channels(DAYS), []);
  const isSupervisor = user?.role === 'SUPERVISOR';
  // "Failures by reason" is report 2: supervisors only (the server refuses it to tellers).
  const failures = useApi(() => (isSupervisor ? reports.failures() : Promise.resolve(null)), [isSupervisor]);
  const latest = useApi(() => transactions.list({ page: 0, size: 8 }), []);

  const refresh = () => [overview, activity, channels, failures, latest].forEach((s) => s.reload());

  const o = overview.data;
  const processedRate = o && o.transactions > 0 ? (o.succeeded / o.transactions) * 100 : null;

  return (
    <>
      <PageHeader
        title={`Welcome, ${user?.displayName ?? ''}`}
        description="Branch position and transaction activity at a glance."
        actions={
          <>
            <button onClick={refresh}>Refresh</button>
            <button className="primary" onClick={() => navigate('/transactions/post?type=DEPOSIT')}>
              Post transaction
            </button>
          </>
        }
      />

      {overview.error && <ErrorMessage error={overview.error} onRetry={overview.reload} />}
      {!o && overview.loading && <Loading />}
      {o && (
        <div className="kpi-row">
          <KpiCard label="Customers" value={formatNumber(o.customers)} note={<Link to="/customers">View customers</Link>} />
          <KpiCard label="Accounts" value={formatNumber(o.accounts)}
                   note={`${formatNumber(o.activeAccounts)} active · ${formatNumber(o.accounts - o.activeAccounts)} inactive or closed`} />
          <KpiCard label="Deposits held" value={formatMoney(o.totalBalance)} note="Sum of all account balances" />
          <KpiCard label="Transactions today" value={formatNumber(o.transactionsToday)}
                   note={`${formatMoney(o.amountToday)} processed`} />
          <KpiCard label="Processing rate" tone="success"
                   value={processedRate === null ? '—' : `${formatNumber(processedRate, 1)}%`}
                   note={`${formatNumber(o.succeeded)} of ${formatNumber(o.transactions)} processed`} />
          <KpiCard label="Exceptions today" tone={o.exceptionsToday > 0 ? 'warning' : 'default'}
                   value={formatNumber(o.exceptionsToday)}
                   note={<Link to="/exceptions">Open exception queue</Link>} />
        </div>
      )}

      <div className="grid main-side" style={{ marginBottom: 16 }}>
        <Panel title="Transaction activity" subtitle={`last ${DAYS} days`}>
          {activity.error && <ErrorMessage error={activity.error} onRetry={activity.reload} />}
          {activity.loading && !activity.data && <Loading />}
          {activity.data && <DailyActivityChart data={activity.data} />}
        </Panel>
        <Panel title="Outcomes" subtitle="all transactions">
          {o && <OutcomeChart succeeded={o.succeeded} rejected={o.rejected} failed={o.failed} />}
          {o && (
            <dl className="details compact" style={{ marginTop: 14 }}>
              <dt>Amount processed</dt>
              <dd className="right">{formatMoney(o.amountMoved)}</dd>
            </dl>
          )}
        </Panel>
      </div>

      <div className="grid main-side" style={{ marginBottom: 16 }}>
        <Panel title="Latest transactions" flush actions={<Link to="/transactions">Transaction enquiry</Link>}>
          {latest.error && <ErrorMessage error={latest.error} onRetry={latest.reload} />}
          {latest.loading && !latest.data && <Loading />}
          {latest.data && <TransactionTable rows={latest.data.items} hideReason emptyText="No transactions yet." />}
        </Panel>

        <div className="stack">
          <Panel title="Channels" subtitle={`last ${DAYS} days`}>
            {channels.error && <ErrorMessage error={channels.error} onRetry={channels.reload} />}
            {channels.data && <ChannelChart data={channels.data} />}
          </Panel>
          {isSupervisor && (
            <Panel title="Exceptions by reason" flush actions={<Link to="/exceptions">View all</Link>}>
              {failures.data && (
                <DataTable
                  columns={[
                    { header: 'Reason', cell: (f) => formatCode(f.errorCategory) },
                    { header: 'Count', numeric: true, cell: (f) => formatNumber(f.transactions) },
                    { header: 'Share', numeric: true, cell: (f) => `${formatNumber(f.pctOfAllFailures, 1)}%` },
                  ]}
                  rows={failures.data}
                  rowKey={(f) => `${f.status}-${f.errorCategory}`}
                  onRowClick={(f) => navigate(`/exceptions?category=${f.errorCategory}`)}
                  emptyText="No exceptions recorded."
                />
              )}
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
