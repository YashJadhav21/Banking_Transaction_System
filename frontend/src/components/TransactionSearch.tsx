import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { transactions, type TransactionQuery } from '../api';
import { downloadCsv } from '../csv';
import { formatCode } from '../format';
import {
  ERROR_CATEGORIES, TRANSACTION_STATUSES, TRANSACTION_TYPES, type ErrorCategory, type TransactionDetails,
  type TransactionStatus, type TransactionType,
} from '../types';
import { useApi } from '../useApi';
import { ErrorMessage, Loading } from './Feedback';
import { Pagination } from './Pagination';
import { TransactionTable } from './TransactionTable';

const PAGE_SIZE = 25;
const FILTER_KEYS = ['search', 'account', 'type', 'status', 'category', 'from', 'to'] as const;
type FilterKey = (typeof FILTER_KEYS)[number];
type Filters = Record<FilterKey, string>;

/**
 * Filter bar + transaction grid + paging, used by Transaction enquiry and the Exception queue.
 *
 * The filters live in the URL (?account=ACC000001&status=REJECTED&page=2), so a filtered
 * list can be bookmarked or linked to, and the browser's Back button restores it.
 * exceptionsOnly limits the list to REJECTED and FAILED transactions.
 */
export function TransactionSearch({ exceptionsOnly = false }: { exceptionsOnly?: boolean }) {
  const [params, setParams] = useSearchParams();
  const applied = Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) ?? ''])) as Filters;
  const page = Number(params.get('page') ?? '0') || 0;

  // The form edits a draft; the list only changes when the user presses Search.
  const [draft, setDraft] = useState<Filters>(applied);
  // When the URL changes from outside (a link, the Back button), show its filters in the form.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setDraft(applied), [params.toString()]);
  const set = (key: FilterKey) => (e: { target: { value: string } }) => setDraft({ ...draft, [key]: e.target.value });

  const query: TransactionQuery = {
    search: applied.search,
    account: applied.account,
    type: applied.type as TransactionType | '',
    status: applied.status as TransactionStatus | '',
    category: applied.category as ErrorCategory | '',
    from: applied.from,
    to: applied.to,
    exceptionsOnly,
    page,
    size: PAGE_SIZE,
  };
  const result = useApi(() => transactions.list(query), [params.toString(), exceptionsOnly]);

  function apply(filters: Filters, nextPage = 0) {
    const next = new URLSearchParams();
    for (const key of FILTER_KEYS) {
      const value = filters[key].trim();
      if (value) next.set(key, key === 'account' ? value.toUpperCase() : value);
    }
    if (nextPage > 0) next.set('page', String(nextPage));
    setParams(next);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    apply(draft);
  }

  function clear() {
    const empty = Object.fromEntries(FILTER_KEYS.map((k) => [k, ''])) as Filters;
    setDraft(empty);
    apply(empty);
  }

  return (
    <>
      <form className="toolbar" onSubmit={submit}>
        <div className="field" style={{ width: 190 }}>
          <label htmlFor="f-search">Reference</label>
          <input id="f-search" type="text" className="mono" value={draft.search} onChange={set('search')} placeholder="TXN-…" />
        </div>
        <div className="field" style={{ width: 140 }}>
          <label htmlFor="f-account">Account</label>
          <input id="f-account" type="text" className="mono" value={draft.account} onChange={set('account')} placeholder="ACC…" />
        </div>
        <div className="field">
          <label htmlFor="f-type">Type</label>
          <select id="f-type" value={draft.type} onChange={set('type')}>
            <option value="">All types</option>
            {TRANSACTION_TYPES.map((t) => <option key={t} value={t}>{formatCode(t)}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="f-status">Status</label>
          <select id="f-status" value={draft.status} onChange={set('status')}>
            <option value="">{exceptionsOnly ? 'Rejected and failed' : 'All statuses'}</option>
            {TRANSACTION_STATUSES.filter((s) => !exceptionsOnly || s !== 'SUCCESS')
              .map((s) => <option key={s} value={s}>{formatCode(s)}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="f-category">Reason</label>
          <select id="f-category" value={draft.category} onChange={set('category')}>
            <option value="">All reasons</option>
            {ERROR_CATEGORIES.map((c) => <option key={c} value={c}>{formatCode(c)}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="f-from">From date</label>
          <input id="f-from" type="date" value={draft.from} max={draft.to || undefined} onChange={set('from')} />
        </div>
        <div className="field">
          <label htmlFor="f-to">To date</label>
          <input id="f-to" type="date" value={draft.to} min={draft.from || undefined} onChange={set('to')} />
        </div>
        <button type="submit" className="primary">Search</button>
        <button type="button" onClick={clear}>Clear</button>
        <div style={{ flex: 1 }} />
        <button type="button" disabled={!result.data?.items.length} onClick={() => exportRows(result.data!.items, exceptionsOnly)}>
          Export CSV
        </button>
      </form>

      {result.error && <div style={{ padding: 14 }}><ErrorMessage error={result.error} onRetry={result.reload} /></div>}
      {result.loading && !result.data && <Loading />}
      {result.data && (
        <>
          <TransactionTable
            rows={result.data.items}
            emptyText={exceptionsOnly ? 'No exceptions match the filters.' : 'No transactions match the filters.'}
          />
          <Pagination page={page} size={PAGE_SIZE} total={result.data.total} onPageChange={(p) => apply(applied, p)} />
        </>
      )}
    </>
  );
}

/** Downloads the rows on screen (one page) as a CSV file. */
function exportRows(rows: TransactionDetails[], exceptionsOnly: boolean) {
  downloadCsv(
    `${exceptionsOnly ? 'exceptions' : 'transactions'}-${new Date().toISOString().slice(0, 10)}.csv`,
    ['Reference', 'Created at', 'Completed at', 'Type', 'Channel', 'From account', 'To account', 'Amount', 'Status', 'Reason code', 'Reason'],
    rows.map((t) => [t.transactionId, t.createdAt, t.completedAt, t.type, t.channel, t.sourceAccount,
      t.destinationAccount, t.amount, t.status, t.errorCategory, t.failureReason]),
  );
}
