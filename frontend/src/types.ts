// The JSON shapes returned by the backend. Field names match the Java records.
// Money values arrive as numbers (Java BigDecimal), dates as ISO-8601 strings.

export type TransactionType = 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER';
export type TransactionStatus = 'SUCCESS' | 'REJECTED' | 'FAILED';
export type AccountStatus = 'ACTIVE' | 'INACTIVE' | 'CLOSED';
export type Channel = 'BRANCH' | 'ATM' | 'INTERNET' | 'MOBILE' | 'UPI';

export const TRANSACTION_TYPES: TransactionType[] = ['DEPOSIT', 'WITHDRAWAL', 'TRANSFER'];
export const TRANSACTION_STATUSES: TransactionStatus[] = ['SUCCESS', 'REJECTED', 'FAILED'];
export const ACCOUNT_STATUSES: AccountStatus[] = ['ACTIVE', 'INACTIVE', 'CLOSED'];
export const CHANNELS: Channel[] = ['BRANCH', 'ATM', 'INTERNET', 'MOBILE', 'UPI'];

/** Why a transaction was not processed. DUPLICATE_TRANSACTION is only ever a response, never stored. */
export const ERROR_CATEGORIES = [
  'INVALID_TRANSACTION', 'ACCOUNT_NOT_FOUND', 'ACCOUNT_INACTIVE', 'INSUFFICIENT_BALANCE',
  'CONCURRENCY_CONFLICT', 'SYSTEM_ERROR',
] as const;
export type ErrorCategory = (typeof ERROR_CATEGORIES)[number];

export type Role = 'TELLER' | 'SUPERVISOR';

export interface StaffUser {
  username: string;
  displayName: string;
  role: Role;
}

export interface Page<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
}

export interface Account {
  accountId: string;
  customerId: number;
  accountType: string;
  balance: number;
  status: AccountStatus;
}

export interface AccountSummary extends Account {
  customerName: string;
}

export interface Customer {
  customerId: number;
  fullName: string;
  email: string;
  phone: string | null;
  createdAt: string;
}

export interface CustomerSummary {
  customerId: number;
  fullName: string;
  email: string;
  phone: string | null;
  accountCount: number;
  totalBalance: number;
}

export interface CustomerProfile {
  customer: Customer;
  accounts: AccountSummary[];
  activeAccounts: number;
  totalBalance: number;
}

export interface NewCustomerRequest {
  fullName: string;
  email: string;
  phone?: string;
}

export interface OpenAccountRequest {
  customerId: number;
  accountType: 'SAVINGS' | 'CURRENT';
  initialDeposit?: number;
}

export interface OpenAccountResult {
  account: Account;
  openingDeposit: TransactionResult | null;
}

export interface StatusChange {
  oldStatus: AccountStatus;
  newStatus: AccountStatus;
  reason: string;
  changedBy: string;
  changedAt: string;
}

export interface StatementLine {
  postedAt: string;
  transactionId: string;
  type: TransactionType;
  description: string;
  channel: Channel | null;
  debit: number | null;
  credit: number | null;
  balance: number;
}

export interface AccountStatement {
  accountId: string;
  customerName: string;
  accountType: string;
  status: AccountStatus;
  fromDate: string;
  toDate: string;
  openingBalance: number;
  totalCredits: number;
  totalDebits: number;
  closingBalance: number;
  lines: StatementLine[];
}

export interface TransactionDetails {
  transactionId: string;
  type: TransactionType;
  amount: number;
  sourceAccount: string | null;
  destinationAccount: string | null;
  channel: Channel | null;
  status: TransactionStatus;
  errorCategory: string | null;
  failureReason: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface TransactionRequest {
  transactionId: string;
  type: TransactionType;
  sourceAccount?: string;
  destinationAccount?: string;
  amount: number;
  channel: Channel;
}

export interface TransactionResult {
  transactionId: string;
  status: TransactionStatus;
  errorCategory: string | null;
  message: string;
  durationMs: number;
}

export interface AuditTrailEntry {
  event: string;
  threadName: string;
  attempt: number;
  durationMs: number;
  sourceBalanceAfter: number | null;
  destinationBalanceAfter: number | null;
  details: string | null;
  createdAt: string;
}

export interface Overview {
  customers: number;
  accounts: number;
  activeAccounts: number;
  totalBalance: number;
  transactions: number;
  succeeded: number;
  rejected: number;
  failed: number;
  amountMoved: number;
  transactionsToday: number;
  amountToday: number;
  exceptionsToday: number;
}

export interface DayActivity {
  day: string;
  transactions: number;
  succeeded: number;
  notSucceeded: number;
  amount: number;
}

export interface ChannelActivity {
  channel: Channel | 'UNSPECIFIED';
  transactions: number;
  amount: number;
}

export interface TopAccount {
  accountId: string;
  customerName: string;
  transactionCount: number;
  totalVolume: number;
}

export interface FailureGroup {
  status: TransactionStatus;
  errorCategory: string;
  transactions: number;
  pctOfAllFailures: number;
  attemptedAmount: number;
  firstSeen: string;
  lastSeen: string;
}

export interface DailyAmount {
  day: string;
  type: TransactionType;
  transactions: number;
  totalAmount: number;
}

export interface BusyAccount {
  accountId: string;
  transactionCount: number;
  succeeded: number;
}

export interface HistoryLine {
  createdAt: string;
  transactionId: string;
  type: TransactionType;
  accountId: string;
  direction: 'DEBIT' | 'CREDIT';
  amount: number;
  status: TransactionStatus;
  failureReason: string | null;
}
