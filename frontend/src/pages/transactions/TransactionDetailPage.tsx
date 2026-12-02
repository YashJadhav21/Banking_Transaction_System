import { Link, useParams } from 'react-router-dom';
import { transactions } from '../../api';
import { DataTable } from '../../components/DataTable';
import { ErrorMessage, Loading, Message } from '../../components/Feedback';
import { PageHeader } from '../../components/PageHeader';
import { Panel } from '../../components/Panel';
import { StatusBadge } from '../../components/StatusBadge';
import { amountInWords, formatChannel, formatCode, formatDateTime, formatMoney, formatNumber } from '../../format';
import { useApi } from '../../useApi';

/** One transaction: what was requested, the outcome and reason, and every audit event recorded for it. */
export function TransactionDetailPage() {
  const transactionId = useParams().transactionId ?? '';
  const txn = useApi(() => transactions.get(transactionId), [transactionId]);
  const audit = useApi(() => transactions.audit(transactionId), [transactionId]);

  const crumbs = [{ label: 'Transactions', to: '/transactions' }, { label: transactionId }];

  if (txn.error) {
    return (
      <>
        <PageHeader title="Transaction details" breadcrumb={crumbs} />
        <ErrorMessage error={txn.error === 'Not found' ? `No transaction with reference ${transactionId}.` : txn.error}
                      onRetry={txn.reload} />
      </>
    );
  }
  if (!txn.data) return <Loading />;

  const t = txn.data;
  const accountLink = (id: string | null) =>
    id ? <Link to={`/accounts/${id}`} className="mono">{id}</Link> : <span className="muted">—</span>;

  return (
    <>
      <PageHeader
        title="Transaction details"
        breadcrumb={crumbs}
        actions={<button onClick={() => window.print()}>Print</button>}
      />

      {t.status !== 'SUCCESS' && (
        <Message tone={t.status === 'REJECTED' ? 'warning' : 'error'}>
          <strong>{formatCode(t.status)} · {formatCode(t.errorCategory)}.</strong>{' '}
          {t.failureReason}{t.failureReason?.endsWith('.') ? '' : '.'}
          {t.status === 'REJECTED' ? ' No money was moved.' : ' The transaction was rolled back; no money was moved.'}
        </Message>
      )}

      <div className="grid main-side">
        <Panel title="Transaction">
          <dl className="details">
            <dt>Reference</dt><dd className="mono">{t.transactionId}</dd>
            <dt>Type</dt><dd>{formatCode(t.type)}</dd>
            <dt>Status</dt><dd><StatusBadge status={t.status} /></dd>
            <dt>Amount</dt>
            <dd>
              <strong>{formatMoney(t.amount)}</strong>
              {t.amount > 0 && <div className="amount-words">{amountInWords(t.amount)}</div>}
            </dd>
            <dt>Debit account</dt><dd>{accountLink(t.sourceAccount)}</dd>
            <dt>Credit account</dt><dd>{accountLink(t.destinationAccount)}</dd>
            <dt>Channel</dt><dd>{formatChannel(t.channel)}</dd>
            <dt>Reason code</dt><dd>{formatCode(t.errorCategory)}</dd>
            <dt>Reason</dt><dd>{t.failureReason ?? '—'}</dd>
          </dl>
        </Panel>
        <Panel title="Timing">
          <dl className="details compact" style={{ gridTemplateColumns: '110px 1fr' }}>
            <dt>Received</dt><dd>{formatDateTime(t.createdAt)}</dd>
            <dt>Completed</dt><dd>{formatDateTime(t.completedAt)}</dd>
          </dl>
        </Panel>
      </div>

      <Panel title="Audit trail" subtitle="every processing event, oldest first" flush>
        {audit.error && <div style={{ padding: 14 }}><ErrorMessage error={audit.error} onRetry={audit.reload} /></div>}
        {audit.loading && !audit.data && <Loading />}
        {audit.data && (
          <DataTable
            columns={[
              { header: 'Time', cell: (e) => formatDateTime(e.createdAt) },
              { header: 'Event', cell: (e) => <StatusBadge status={e.event} /> },
              { header: 'Processed by', cell: (e) => <span className="mono">{e.threadName}</span> },
              { header: 'Attempt', numeric: true, cell: (e) => e.attempt },
              { header: 'Duration', numeric: true, cell: (e) => `${formatNumber(e.durationMs)} ms` },
              { header: 'Debit a/c balance after', numeric: true, cell: (e) => formatMoney(e.sourceBalanceAfter) },
              { header: 'Credit a/c balance after', numeric: true, cell: (e) => formatMoney(e.destinationBalanceAfter) },
              { header: 'Details', wrap: true, cell: (e) => e.details ?? '' },
            ]}
            rows={audit.data}
            rowKey={(e) => `${e.createdAt}-${e.event}-${e.attempt}`}
            emptyText="No audit events recorded."
          />
        )}
      </Panel>
    </>
  );
}
