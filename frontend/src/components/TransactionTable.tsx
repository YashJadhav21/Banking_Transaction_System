import { useNavigate } from 'react-router-dom';
import { formatChannel, formatCode, formatDateTime, formatMoney } from '../format';
import type { TransactionDetails } from '../types';
import { DataTable, type Column } from './DataTable';
import { StatusBadge } from './StatusBadge';

const COLUMNS: Column<TransactionDetails>[] = [
  { header: 'Date / time', cell: (t) => formatDateTime(t.createdAt) },
  { header: 'Reference', cell: (t) => <span className="mono">{t.transactionId}</span> },
  { header: 'Type', cell: (t) => formatCode(t.type) },
  { header: 'Channel', cell: (t) => formatChannel(t.channel) },
  { header: 'From account', cell: (t) => <span className="mono">{t.sourceAccount ?? '—'}</span> },
  { header: 'To account', cell: (t) => <span className="mono">{t.destinationAccount ?? '—'}</span> },
  { header: 'Amount', numeric: true, cell: (t) => formatMoney(t.amount) },
  { header: 'Status', cell: (t) => <StatusBadge status={t.status} /> },
  { header: 'Reason', wrap: true, cell: (t) => t.failureReason ?? '' },
];

/** The standard transaction grid. A click on a row opens the transaction's details. */
export function TransactionTable({ rows, emptyText = 'No transactions found.', hideReason = false }: {
  rows: TransactionDetails[];
  emptyText?: string;
  hideReason?: boolean;
}) {
  const navigate = useNavigate();
  const columns = hideReason ? COLUMNS.filter((c) => c.header !== 'Reason') : COLUMNS;
  return (
    <DataTable
      columns={columns}
      rows={rows}
      rowKey={(t) => t.transactionId}
      onRowClick={(t) => navigate(`/transactions/${encodeURIComponent(t.transactionId)}`)}
      emptyText={emptyText}
    />
  );
}
