import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { customers } from '../../api';
import { DataTable } from '../../components/DataTable';
import { ErrorMessage, Loading } from '../../components/Feedback';
import { PageHeader } from '../../components/PageHeader';
import { Pagination } from '../../components/Pagination';
import { Panel } from '../../components/Panel';
import { formatMoney, formatNumber } from '../../format';
import { useApi } from '../../useApi';

const PAGE_SIZE = 20;

/** Customer search by name, e-mail or phone. A click on a row opens the customer's profile. */
export function CustomerListPage() {
  const navigate = useNavigate();
  const [text, setText] = useState('');      // what is typed in the box
  const [search, setSearch] = useState('');  // what was last searched for
  const [page, setPage] = useState(0);

  const result = useApi(() => customers.list({ search, page, size: PAGE_SIZE }), [search, page]);

  function submit(event: FormEvent) {
    event.preventDefault();
    setSearch(text.trim());
    setPage(0);
  }

  function clear() {
    setText('');
    setSearch('');
    setPage(0);
  }

  return (
    <>
      <PageHeader
        title="Customer search"
        description="Find a customer by name, e-mail address or phone number."
        breadcrumb={[{ label: 'Customers' }]}
        actions={<button className="primary" onClick={() => navigate('/customers/new')}>New customer</button>}
      />

      <Panel flush>
        <form className="toolbar" onSubmit={submit}>
          <div className="field" style={{ flex: '1 1 320px' }}>
            <label htmlFor="customer-search">Name, e-mail or phone</label>
            <input id="customer-search" type="text" value={text} onChange={(e) => setText(e.target.value)}
                   placeholder="e.g. Meera or 98200" />
          </div>
          <button type="submit" className="primary">Search</button>
          <button type="button" onClick={clear}>Clear</button>
        </form>

        {result.error && <div style={{ padding: 14 }}><ErrorMessage error={result.error} onRetry={result.reload} /></div>}
        {result.loading && !result.data && <Loading />}
        {result.data && (
          <>
            <DataTable
              columns={[
                { header: 'Customer ID', cell: (c) => <span className="mono">{c.customerId}</span> },
                { header: 'Name', cell: (c) => <strong>{c.fullName}</strong> },
                { header: 'E-mail', cell: (c) => c.email },
                { header: 'Phone', cell: (c) => c.phone ?? '—' },
                { header: 'Accounts', numeric: true, cell: (c) => formatNumber(c.accountCount) },
                { header: 'Total balance', numeric: true, cell: (c) => formatMoney(c.totalBalance) },
              ]}
              rows={result.data.items}
              rowKey={(c) => c.customerId}
              onRowClick={(c) => navigate(`/customers/${c.customerId}`)}
              emptyText={search ? `No customer matches "${search}".` : 'No customers yet.'}
            />
            <Pagination page={page} size={PAGE_SIZE} total={result.data.total} onPageChange={setPage} />
          </>
        )}
      </Panel>
    </>
  );
}
