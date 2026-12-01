import { useEffect, useState } from 'react';
import { accounts } from '../api';
import { formatCode, formatMoney } from '../format';
import type { AccountSummary } from '../types';

interface Props {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Tells the parent which account was found (or null), e.g. to show its balance. */
  onResolved?: (account: AccountSummary | null) => void;
  required?: boolean;
}

/**
 * Account number input. Shortly after typing stops it looks the account up and shows
 * the holder's name, status and balance under the field, so the teller can check
 * they have the right account before posting.
 */
export function AccountPicker({ id, label, value, onChange, onResolved, required = true }: Props) {
  const [found, setFound] = useState<AccountSummary | null>(null);
  const [state, setState] = useState<'idle' | 'checking' | 'found' | 'missing' | 'error'>('idle');

  useEffect(() => {
    const accountId = value.trim().toUpperCase();
    if (accountId.length < 7) {   // shortest valid number is ACC + 4 digits
      setFound(null);
      setState('idle');
      onResolved?.(null);
      return;
    }
    let cancelled = false;
    setState('checking');
    // Wait 400 ms after the last key press, so we do not query on every keystroke.
    const timer = setTimeout(() => {
      accounts.lookup(accountId)
        .then((account) => {
          if (cancelled) return;
          setFound(account);
          setState(account ? 'found' : 'missing');
          onResolved?.(account);
        })
        .catch(() => {
          if (!cancelled) setState('error');
        });
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {required && <span className="required">*</span>}
      </label>
      <input
        id={id}
        type="text"
        className="mono"
        value={value}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        placeholder="e.g. ACC000123"
        autoComplete="off"
      />
      {state === 'checking' && <span className="hint">Looking up account…</span>}
      {state === 'missing' && <span className="hint error">No account with this number</span>}
      {state === 'error' && <span className="hint error">Could not check the account</span>}
      {state === 'found' && found && (
        <span className={found.status === 'ACTIVE' ? 'hint ok' : 'hint error'}>
          {found.customerName} · {formatCode(found.status)} · Balance {formatMoney(found.balance)}
        </span>
      )}
    </div>
  );
}
