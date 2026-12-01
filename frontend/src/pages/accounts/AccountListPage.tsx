import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { accounts } from '../../api';
import { DataTable } from '../../components/DataTable';
import { ErrorMessage, Loading } from '../../components/Feedback';
import { PageHeader } from '../../components/PageHeader';
import { Pagination } from '../../components/Pagination';
import { Panel } from '../../components/Panel';
import { StatusBadge } from '../../components/StatusBadge';
import { formatCode, formatMoney } from '../../format';
import { ACCOUNT_STATUSES, type AccountStatus } from '../../types';
import { useApi } from '../../useApi';

const PAGE_SIZE = 20;

/** Account search by account number or holder name, optionally only one status. */
export function AccountListPage() {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<AccountStatus | ''>('');
  const [page, setPage] = useState(0);

  const result = useApi(() => accounts.list({ search, status, page, size: PAGE_SIZE }), [search, status, page]);

  function submit(event: FormEvent) {
    event.preventDefault();
    setSearch(text.trim());
    setPage(0);
  }

  return (
    <>
      <PageHeader
        title="Account search"
        description="Find an account by account number or account holder."
        breadcrumb={[{ label: 'Accounts' }]}
        actions={<button className="primary" onClick={() => navigate('/accounts/open')}>Open account</button>}
      />

      <Panel flush>
        <form className="toolbar" onSubmit={submit}>
          <div className="field" style={{ flex: '1 1 300px' }}>
            <label htmlFor="account-search">Account number or holder name</label>
            <input id="account-search" type="text" value={text} onChange={(e) => setText(e.target.value)}
                   placeholder="e.g. ACC000123 or Meera" />
          </div>
          <div className="field">
            <label htmlFor="account-status">Status</label>
            <select id="account-status" value={status}
                    onChange={(e) => { setStatus(e.target.value as AccountStatus | ''); setPage(0); }}>
              <option value="">All statuses</option>
              {ACCOUNT_STATUSES.map((s) => <option key={s} value={s}>{formatCode(s)}</option>)}
            </select>
          </div>
          <button type="submit" className="primary">Search</button>
          <button type="button" onClick={() => { setText(''); setSearch(''); setStatus(''); setPage(0); }}>Clear</button>
        </form>

        {result.error && <div style={{ padding: 14 }}><ErrorMessage error={result.error} onRetry={result.reload} /></div>}
        {result.loading && !result.data && <Loading />}
        {result.data && (
          <>
            <DataTable
              columns={[
                { header: 'Account number', cell: (a) => <span className="mono">{a.accountId}</span> },
                { header: 'Account holder', cell: (a) => a.customerName },
                { header: 'Customer ID', cell: (a) => <span className="mono">{a.customerId}</span> },
                { header: 'Type', cell: (a) => formatCode(a.accountType) },
                { header: 'Status', cell: (a) => <StatusBadge status={a.status} /> },
                { header: 'Balance', numeric: true, cell: (a) => formatMoney(a.balance) },
              ]}
              rows={result.data.items}
              rowKey={(a) => a.accountId}
              onRowClick={(a) => navigate(`/accounts/${a.accountId}`)}
              emptyText="No accounts match the search."
            />
            <Pagination page={page} size={PAGE_SIZE} total={result.data.total} onPageChange={setPage} />
          </>
        )}
      </Panel>
    </>
  );
}
