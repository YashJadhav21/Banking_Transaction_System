import { describe, expect, it } from 'vitest';
import type { AccountSummary } from '../../types';
import { validateTransaction, type TransactionInput } from './PostTransactionPage';

function account(accountId: string, balance: number, status: AccountSummary['status'] = 'ACTIVE'): AccountSummary {
  return { accountId, customerId: 1, accountType: 'SAVINGS', balance, status, customerName: 'Test Customer' };
}

const RICH = account('ACC000001', 10_000);
const POOR = account('ACC000002', 100);

/** A valid withdrawal; each test changes one thing. */
function withdrawal(changes: Partial<TransactionInput> = {}): TransactionInput {
  return {
    type: 'WITHDRAWAL', source: 'ACC000001', destination: '', amount: '500',
    sourceAccount: RICH, destinationAccount: null, ...changes,
  };
}

describe('validateTransaction (front-end validation gate)', () => {
  it('accepts a valid withdrawal, deposit and transfer', () => {
    expect(validateTransaction(withdrawal())).toEqual([]);
    expect(validateTransaction({
      type: 'DEPOSIT', source: '', destination: 'ACC000002', amount: '1.50',
      sourceAccount: null, destinationAccount: POOR,
    })).toEqual([]);
    expect(validateTransaction({
      type: 'TRANSFER', source: 'ACC000001', destination: 'ACC000002', amount: '7000',
      sourceAccount: RICH, destinationAccount: POOR,
    })).toEqual([]);
  });

  it('blocks an account that does not exist', () => {
    const problems = validateTransaction(withdrawal({ source: 'ACC999999', sourceAccount: null }));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('was not found');
  });

  it('does not trust a lookup that belongs to the previous account number', () => {
    // The field now says ACC000003, but the last finished lookup was for ACC000001.
    expect(validateTransaction(withdrawal({ source: 'ACC000003' }))[0]).toContain('was not found');
  });

  it('blocks an inactive or closed account', () => {
    expect(validateTransaction(withdrawal({ sourceAccount: account('ACC000001', 10_000, 'INACTIVE') }))[0])
      .toContain('is inactive');
    expect(validateTransaction({
      type: 'DEPOSIT', source: '', destination: 'ACC000002', amount: '10',
      sourceAccount: null, destinationAccount: account('ACC000002', 0, 'CLOSED'),
    })[0]).toContain('is closed');
  });

  it('blocks invalid amounts and the per-transaction limit', () => {
    for (const amount of ['', '0', '-5', 'abc', '10.555']) {
      expect(validateTransaction(withdrawal({ amount }))[0]).toContain('positive number');
    }
    expect(validateTransaction(withdrawal({ amount: '10000000.01' }))[0]).toContain('cannot be more than');
  });

  it('blocks a debit larger than the balance (the ₹7,000 + ₹5,000 case, second withdrawal)', () => {
    const afterFirst = account('ACC000001', 3_000);
    expect(validateTransaction(withdrawal({ amount: '5000', sourceAccount: afterFirst }))[0])
      .toContain('Insufficient balance');
  });

  it('blocks a transfer to the same account', () => {
    expect(validateTransaction({
      type: 'TRANSFER', source: 'ACC000001', destination: 'acc000001', amount: '10',
      sourceAccount: RICH, destinationAccount: RICH,
    })).toContain('The two accounts of a transfer must be different.');
  });
});
