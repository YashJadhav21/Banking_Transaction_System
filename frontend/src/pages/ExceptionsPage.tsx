import { useSearchParams } from 'react-router-dom';
import { reports } from '../api';
import { useAuth } from '../auth';
import { ErrorMessage } from '../components/Feedback';
import { PageHeader } from '../components/PageHeader';
import { Panel } from '../components/Panel';
import { TransactionSearch } from '../components/TransactionSearch';
import { formatCode, formatDateTime, formatNumber } from '../format';
import { ERROR_CATEGORIES } from '../types';
import { useApi } from '../useApi';

/** What a teller should know or do about each kind of exception. */
const GUIDANCE: Record<string, string> = {
  INVALID_TRANSACTION: 'Request data was wrong (e.g. negative amount). Re-enter with correct details.',
  ACCOUNT_NOT_FOUND: 'Account number does not exist. Confirm the number with the customer.',
  ACCOUNT_INACTIVE: 'Account is inactive or closed. A supervisor must reactivate it first.',
  INSUFFICIENT_BALANCE: 'Debit amount exceeded the balance. Customer may retry with a lower amount.',
  CONCURRENCY_CONFLICT: 'Lock timeout under heavy load after retries. Safe to post again with a new reference.',
  SYSTEM_ERROR: 'Unexpected technical error, rolled back. Report to IT support with the reference.',
};

/**
 * Investigation queue: every rejected or failed transaction, grouped by reason at the top.
 * A click on a reason card filters the list below to that reason.
 */
export function ExceptionsPage() {
  const [params, setParams] = useSearchParams();
  const selected = params.get('category') ?? '';
  const { user } = useAuth();
  const isSupervisor = user?.role === 'SUPERVISOR';
  // The summary cards use report 2 (supervisors only). Tellers filter the list by reason instead.
  const failures = useApi(() => (isSupervisor ? reports.failures() : Promise.resolve(null)), [isSupervisor]);

  // The report groups by (status, reason); one card per reason adds the groups together.
  const byCategory = ERROR_CATEGORIES.map((category) => {
    const groups = failures.data?.filter((f) => f.errorCategory === category) ?? [];
    return {
      category,
      count: groups.reduce((sum, g) => sum + g.transactions, 0),
      // ISO timestamps sort correctly as text, so the largest string is the latest time.
      lastSeen: groups.reduce<string | null>((latest, g) => (latest && latest > g.lastSeen ? latest : g.lastSeen), null),
    };
  });
  const total = byCategory.reduce((sum, c) => sum + c.count, 0);

  function select(category: string) {
    setParams(category && category !== selected ? { category } : {});
  }

  return (
    <>
      <PageHeader
        title="Exception queue"
        description="Rejected and failed transactions with their reasons. No money moved for any of them."
        breadcrumb={[{ label: 'Exceptions' }]}
        actions={isSupervisor ? <button onClick={failures.reload}>Refresh</button> : undefined}
      />

      {failures.error && <ErrorMessage error={failures.error} onRetry={failures.reload} />}
      {failures.data && (
        <div className="exception-cards">
          {byCategory.map((c) => (
            <button
              key={c.category}
              className={`exception-card${selected === c.category ? ' selected' : ''}`}
              onClick={() => select(c.category)}
              aria-pressed={selected === c.category}
            >
              <span className="label">{formatCode(c.category)}</span>
              <span className="value">{formatNumber(c.count)}</span>
              <span className="note">{total ? `${formatNumber((c.count / total) * 100, 1)}% of exceptions` : '—'}</span>
              <span className="note">{c.lastSeen ? `Last ${formatDateTime(c.lastSeen)}` : 'None recorded'}</span>
            </button>
          ))}
        </div>
      )}

      {selected && GUIDANCE[selected] && (
        <Panel>
          <strong>{formatCode(selected)}:</strong> {GUIDANCE[selected]}{' '}
          <button className="link" onClick={() => select('')}>Show all reasons</button>
        </Panel>
      )}

      <Panel title="Exceptions" flush>
        <TransactionSearch exceptionsOnly />
      </Panel>
    </>
  );
}
