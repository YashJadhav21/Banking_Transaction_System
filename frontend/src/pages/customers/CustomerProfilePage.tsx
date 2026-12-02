import { useNavigate, useParams } from 'react-router-dom';
import { customers, reports } from '../../api';
import { useAuth } from '../../auth';
import { DataTable } from '../../components/DataTable';
import { ErrorMessage, Loading } from '../../components/Feedback';
import { PageHeader } from '../../components/PageHeader';
import { Panel } from '../../components/Panel';
import { StatusBadge } from '../../components/StatusBadge';
import { formatCode, formatDateTime, formatMoney, formatNumber, initials } from '../../format';
import { useApi } from '../../useApi';

/** Customer 360 view: identity, every account they hold, and their latest transactions across accounts. */
export function CustomerProfilePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isSupervisor = user?.role === 'SUPERVISOR';
  const customerId = Number(useParams().customerId);
  const profile = useApi(() => customers.profile(customerId), [customerId]);
  // Cross-account history is report 5, which only supervisors may open. Tellers open an
  // account from the list above to see its statement instead.
  const history = useApi(
    () => (isSupervisor ? reports.customerHistory(customerId, 15) : Promise.resolve(null)),
    [customerId, isSupervisor],
  );

  const crumbs = [
    { label: 'Customers', to: '/customers' },
    { label: profile.data?.customer.fullName ?? `Customer ${customerId}` },
  ];

  if (profile.error) {
    return (
      <>
        <PageHeader title="Customer profile" breadcrumb={crumbs} />
        <ErrorMessage error={profile.error} onRetry={profile.reload} />
      </>
    );
  }
  if (!profile.data) return <Loading />;

  const { customer, accounts, activeAccounts, totalBalance } = profile.data;

  return (
    <>
      <PageHeader
        title="Customer profile"
        breadcrumb={crumbs}
        actions={
          <>
            {isSupervisor && (
              <button onClick={() => navigate(`/reports/customer-history?customer=${customer.customerId}`)}>
                Full history
              </button>
            )}
            <button className="primary" onClick={() => navigate(`/accounts/open?customer=${customer.customerId}`)}>
              Open account
            </button>
          </>
        }
      />

      <div className="summary-card">
        <div className="avatar large" aria-hidden="true">{initials(customer.fullName)}</div>
        <div className="summary-main">
          <h2>{customer.fullName}</h2>
          <div className="summary-meta">
            <span>Customer ID <strong className="mono">{customer.customerId}</strong></span>
            <span>{customer.email}</span>
            <span>{customer.phone ?? 'No phone on record'}</span>
            <span>Customer since {formatDateTime(customer.createdAt).slice(0, 11)}</span>
          </div>
        </div>
        <div className="summary-figure">
          <div className="label">Active / total accounts</div>
          <div className="value">{formatNumber(activeAccounts)} / {formatNumber(accounts.length)}</div>
        </div>
        <div className="summary-figure">
          <div className="label">Total balance</div>
          <div className="value">{formatMoney(totalBalance)}</div>
        </div>
      </div>

      <Panel title="Accounts" subtitle={`${accounts.length} held`} flush>
        <DataTable
          columns={[
            { header: 'Account number', cell: (a) => <span className="mono">{a.accountId}</span> },
            { header: 'Type', cell: (a) => formatCode(a.accountType) },
            { header: 'Status', cell: (a) => <StatusBadge status={a.status} /> },
            { header: 'Balance', numeric: true, cell: (a) => formatMoney(a.balance) },
          ]}
          rows={accounts}
          rowKey={(a) => a.accountId}
          onRowClick={(a) => navigate(`/accounts/${a.accountId}`)}
          emptyText="This customer has no accounts yet."
        />
      </Panel>

      {isSupervisor && (
        <Panel title="Recent transactions" subtitle="all accounts of this customer" flush>
          {history.error && <div style={{ padding: 14 }}><ErrorMessage error={history.error} onRetry={history.reload} /></div>}
          {history.loading && !history.data && <Loading />}
          {history.data && (
            <DataTable
              columns={[
                { header: 'Date / time', cell: (h) => formatDateTime(h.createdAt) },
                { header: 'Reference', cell: (h) => <span className="mono">{h.transactionId}</span> },
                { header: 'Account', cell: (h) => <span className="mono">{h.accountId}</span> },
                { header: 'Type', cell: (h) => formatCode(h.type) },
                {
                  header: 'Debit', numeric: true,
                  cell: (h) => (h.direction === 'DEBIT' ? <span className="amount-debit">{formatMoney(h.amount)}</span> : ''),
                },
                {
                  header: 'Credit', numeric: true,
                  cell: (h) => (h.direction === 'CREDIT' ? <span className="amount-credit">{formatMoney(h.amount)}</span> : ''),
                },
                { header: 'Status', cell: (h) => <StatusBadge status={h.status} /> },
              ]}
              rows={history.data}
              // A transfer between two accounts of the same customer appears twice (debit and credit).
              rowKey={(h) => `${h.transactionId}-${h.accountId}-${h.direction}`}
              onRowClick={(h) => navigate(`/transactions/${encodeURIComponent(h.transactionId)}`)}
              emptyText="No transactions yet."
            />
          )}
        </Panel>
      )}
    </>
  );
}
