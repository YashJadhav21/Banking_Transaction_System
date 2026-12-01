import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { transactions } from '../../api';
import { useAuth } from '../../auth';
import { AccountPicker } from '../../components/AccountPicker';
import { ErrorMessage, Message } from '../../components/Feedback';
import { Modal } from '../../components/Modal';
import { PageHeader } from '../../components/PageHeader';
import { Panel } from '../../components/Panel';
import { StatusBadge } from '../../components/StatusBadge';
import { Tabs } from '../../components/Tabs';
import { amountInWords, formatCode, formatDateTime, formatMoney, newTransactionId } from '../../format';
import {
  CHANNELS, TRANSACTION_TYPES, type AccountSummary, type Channel, type TransactionRequest, type TransactionResult,
  type TransactionType,
} from '../../types';

const TITLES: Record<TransactionType, string> = {
  DEPOSIT: 'Cash deposit',
  WITHDRAWAL: 'Cash withdrawal',
  TRANSFER: 'Fund transfer',
};

interface Receipt {
  request: TransactionRequest;
  result: TransactionResult;
  postedAt: string;
  from: AccountSummary | null;
  to: AccountSummary | null;
}

/**
 * Posts a deposit, withdrawal or transfer: fill in the form, check the details in the
 * confirmation box, post, and print the receipt.
 *
 * The reference (transaction id) is created once per form. If the network fails and the
 * teller posts again, the same reference is sent, so the backend's idempotency check
 * guarantees the money moves at most once.
 */
export function PostTransactionPage() {
  const [params] = useSearchParams();
  const typeParam = params.get('type') as TransactionType | null;
  const type: TransactionType = typeParam && TRANSACTION_TYPES.includes(typeParam) ? typeParam : 'DEPOSIT';
  // key: choosing another type (tab or side menu) starts with a fresh form and a new reference.
  return <PostTransactionForm key={type} type={type} />;
}

function PostTransactionForm({ type }: { type: TransactionType }) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();

  const [reference, setReference] = useState(() => newTransactionId());
  const [source, setSource] = useState(type === 'DEPOSIT' ? '' : params.get('account') ?? '');
  const [destination, setDestination] = useState(type === 'DEPOSIT' ? params.get('account') ?? '' : '');
  const [sourceAccount, setSourceAccount] = useState<AccountSummary | null>(null);
  const [destinationAccount, setDestinationAccount] = useState<AccountSummary | null>(null);
  const [amount, setAmount] = useState('');
  const [channel, setChannel] = useState<Channel>('BRANCH');
  const [problems, setProblems] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);

  const needsSource = type !== 'DEPOSIT';
  const needsDestination = type !== 'WITHDRAWAL';
  const amountValue = Number(amount);

  /** A new, empty form (also used when switching tabs). */
  function startNew(nextType: TransactionType = type) {
    setParams({ type: nextType });
    setReference(newTransactionId());
    setSource('');
    setDestination('');
    setAmount('');
    setProblems([]);
    setError(null);
    setReceipt(null);
  }

  function review(event: FormEvent) {
    event.preventDefault();
    const found: string[] = [];
    if (needsSource && !source.trim()) found.push('Enter the account to debit.');
    if (needsDestination && !destination.trim()) found.push('Enter the account to credit.');
    if (type === 'TRANSFER' && source.trim() && source.trim() === destination.trim()) {
      found.push('The two accounts of a transfer must be different.');
    }
    if (!/^\d+(\.\d{1,2})?$/.test(amount.trim()) || amountValue <= 0) {
      found.push('Amount must be a positive number with at most two decimals.');
    }
    setProblems(found);
    setError(null);
    if (found.length === 0) setConfirming(true);
  }

  async function post() {
    const request: TransactionRequest = {
      transactionId: reference,
      type,
      sourceAccount: needsSource ? source.trim() : undefined,
      destinationAccount: needsDestination ? destination.trim() : undefined,
      amount: amountValue,
      channel,
    };
    setBusy(true);
    setError(null);
    try {
      const { result } = await transactions.post(request);
      setReceipt({
        request, result, postedAt: new Date().toISOString(),
        from: sourceAccount, to: destinationAccount,
      });
    } catch (e) {
      // Nothing is known about the outcome: keep the same reference so posting again is safe.
      setError(`${(e as Error).message} You can post again safely: the same reference ${reference} is used, so the amount cannot be applied twice.`);
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <>
      <PageHeader
        title={TITLES[type]}
        description="Post a transaction on behalf of a customer."
        breadcrumb={[{ label: 'Transactions', to: '/transactions' }, { label: TITLES[type] }]}
      />

      {receipt ? (
        <ReceiptView receipt={receipt} postedBy={user?.displayName ?? ''} onNew={() => startNew()} />
      ) : (
        <Panel flush>
          <Tabs<TransactionType>
            tabs={TRANSACTION_TYPES.map((t) => ({ key: t, label: TITLES[t] }))}
            active={type}
            onChange={(t) => startNew(t)}
          />
          <form onSubmit={review} noValidate style={{ padding: 18, maxWidth: 760 }}>
            {problems.length > 0 && (
              <Message tone="error">
                Please correct the following:
                <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{problems.map((p) => <li key={p}>{p}</li>)}</ul>
              </Message>
            )}
            {error && <ErrorMessage error={error} />}

            <div className="form-grid">
              {needsSource && (
                <AccountPicker id="source" label={type === 'TRANSFER' ? 'From account (debit)' : 'Account to debit'}
                               value={source} onChange={setSource} onResolved={setSourceAccount} />
              )}
              {needsDestination && (
                <AccountPicker id="destination" label={type === 'TRANSFER' ? 'To account (credit)' : 'Account to credit'}
                               value={destination} onChange={setDestination} onResolved={setDestinationAccount} />
              )}
              <div className="field">
                <label htmlFor="amount">Amount (₹)<span className="required">*</span></label>
                <input id="amount" type="text" inputMode="decimal" className="right" value={amount}
                       onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
                {amountValue > 0 && <span className="hint">{amountInWords(amountValue)}</span>}
              </div>
              <div className="field">
                <label htmlFor="channel">Channel</label>
                <select id="channel" value={channel} onChange={(e) => setChannel(e.target.value as Channel)}>
                  {CHANNELS.map((c) => <option key={c} value={c}>{formatCode(c)}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="reference">Reference</label>
                <input id="reference" type="text" className="mono" value={reference} readOnly />
                <span className="hint">Generated by the system. Re-posting the same reference never moves money twice.</span>
              </div>
            </div>

            {sourceAccount && amountValue > sourceAccount.balance && (
              <Message tone="warning">
                The amount is more than the available balance ({formatMoney(sourceAccount.balance)}). The transaction will be rejected.
              </Message>
            )}

            <div className="form-actions">
              <button type="submit" className="primary">Review and post</button>
              <button type="button" onClick={() => startNew()}>Clear</button>
            </div>
          </form>
        </Panel>
      )}

      {confirming && (
        <Modal
          title={`Confirm ${TITLES[type].toLowerCase()}`}
          onClose={() => setConfirming(false)}
          footer={
            <>
              <button onClick={() => setConfirming(false)}>Back</button>
              <button className="primary" disabled={busy} onClick={post}>{busy ? 'Posting…' : 'Confirm and post'}</button>
            </>
          }
        >
          <dl className="details compact">
            <dt>Reference</dt><dd className="mono">{reference}</dd>
            {needsSource && <><dt>Debit account</dt><dd><AccountLine id={source} account={sourceAccount} /></dd></>}
            {needsDestination && <><dt>Credit account</dt><dd><AccountLine id={destination} account={destinationAccount} /></dd></>}
            <dt>Channel</dt><dd>{formatCode(channel)}</dd>
            <dt>Amount</dt><dd style={{ fontSize: 18 }}>{formatMoney(amountValue)}</dd>
          </dl>
          <div className="amount-words">{amountInWords(amountValue)}</div>
        </Modal>
      )}
    </>
  );
}

function AccountLine({ id, account }: { id: string; account: AccountSummary | null }) {
  return (
    <>
      <span className="mono">{id}</span>
      {account ? ` · ${account.customerName}` : <span className="muted"> · not verified</span>}
    </>
  );
}

/** The printable transaction receipt, for successful and unsuccessful outcomes alike. */
function ReceiptView({ receipt, postedBy, onNew }: { receipt: Receipt; postedBy: string; onNew: () => void }) {
  const { request, result } = receipt;
  const ok = result.status === 'SUCCESS';
  return (
    <>
      <Message tone={ok ? 'success' : result.status === 'REJECTED' ? 'warning' : 'error'}>
        <strong>{ok ? 'Transaction posted.' : result.status === 'REJECTED' ? 'Transaction rejected.' : 'Transaction failed.'}</strong>{' '}
        {result.message}
      </Message>

      <Panel>
        <div className="document" style={{ padding: 0 }}>
          <div className="document-head">
            <div>
              <div className="doc-bank">TPS Core Banking · Head Office (0001)</div>
              <h2>{TITLES[request.type]} receipt</h2>
            </div>
            <StatusBadge status={result.status} />
          </div>
          <dl className="details">
            <dt>Reference</dt><dd className="mono">{result.transactionId}</dd>
            <dt>Date / time</dt><dd>{formatDateTime(receipt.postedAt)}</dd>
            {request.sourceAccount && (
              <><dt>Debited account</dt><dd><AccountLine id={request.sourceAccount} account={receipt.from} /></dd></>
            )}
            {request.destinationAccount && (
              <><dt>Credited account</dt><dd><AccountLine id={request.destinationAccount} account={receipt.to} /></dd></>
            )}
            <dt>Channel</dt><dd>{formatCode(request.channel)}</dd>
            <dt>Amount</dt>
            <dd>
              <strong style={{ fontSize: 16 }}>{formatMoney(request.amount)}</strong>
              <div className="amount-words">{amountInWords(request.amount)}</div>
            </dd>
            <dt>Outcome</dt><dd>{formatCode(result.status)}{result.errorCategory ? ` · ${formatCode(result.errorCategory)}` : ''}</dd>
            <dt>Posted by</dt><dd>{postedBy}</dd>
          </dl>
          <p className="muted" style={{ fontSize: 12, marginTop: 14 }}>
            This is a system-generated receipt. Keep the reference for any enquiry.
          </p>
        </div>
        <div className="form-actions no-print">
          <button className="primary" onClick={onNew}>New transaction</button>
          <button onClick={() => window.print()}>Print receipt</button>
          <Link className="button" to={`/transactions/${encodeURIComponent(result.transactionId)}`}>View details and audit trail</Link>
        </div>
      </Panel>
    </>
  );
}
