import { formatCode } from '../format';

/** Which badge colour each status gets. Anything not listed is shown in grey. */
const TONES: Record<string, 'success' | 'warning' | 'danger' | 'neutral'> = {
  SUCCESS: 'success',
  ACTIVE: 'success',
  REJECTED: 'warning',
  INACTIVE: 'warning',
  DUPLICATE_ATTEMPT: 'warning',
  FAILED: 'danger',
  CLOSED: 'danger',
};

/** A small coloured label for a transaction status, account status or audit event. */
export function StatusBadge({ status }: { status: string }) {
  const tone = TONES[status] ?? 'neutral';
  return <span className={`badge ${tone}`}>{formatCode(status)}</span>;
}
