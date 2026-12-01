// All calls to the backend live here, so pages never build URLs themselves.
// Every request carries the logged-in user's credentials (HTTP Basic). If the server
// answers 401, the session handler (set by auth.tsx) logs the user out.
import type {
  Account, AccountStatement, AccountStatus, AccountSummary, AuditTrailEntry, BusyAccount, ChannelActivity,
  Customer, CustomerProfile, CustomerSummary, DailyAmount, DayActivity, ErrorCategory, FailureGroup, HistoryLine,
  NewCustomerRequest, OpenAccountRequest, OpenAccountResult, Overview, Page, StaffUser, StatusChange, TopAccount,
  TransactionDetails, TransactionRequest, TransactionResult, TransactionStatus, TransactionType,
} from './types';

/** Thrown when the backend answers with an error status. message is shown to the user. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

// ---- Credentials ------------------------------------------------------------

let authHeader: string | null = null;
let onUnauthorized: () => void = () => undefined;

/** Called by auth.tsx after login / logout. */
export function setCredentials(header: string | null) {
  authHeader = header;
}

/** Called by auth.tsx: what to do when the server says the login is no longer valid. */
export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}

/** "Basic dGVsbGVyOlRlbGxlckAxMjM=" for HTTP Basic authentication. */
export function basicHeader(username: string, password: string): string {
  return `Basic ${btoa(`${username}:${password}`)}`;
}

// ---- Low-level request helpers ----------------------------------------------

/** Builds "?a=1&b=x", leaving out empty values. */
function query(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '' && value !== false) {
      search.set(key, String(value));
    }
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

/**
 * Reads a response body as JSON. Returns null for an empty body, and also for a body
 * that is not JSON (e.g. the HTML error page a proxy sends while the backend restarts).
 */
async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Error bodies are RFC 9457 "problem details": { title, detail, errors? }. */
function errorMessage(body: unknown, status: number): string {
  if (body && typeof body === 'object') {
    const problem = body as { detail?: string; errors?: string[] };
    if (problem.errors?.length) return problem.errors.join('; ');
    if (problem.detail) return problem.detail;
  }
  if (status === 401) return 'Your session has ended. Please log in again.';
  if (status === 403) return 'You do not have permission for this action.';
  if (status === 404) return 'Not found';
  if (status === 502 || status === 503 || status === 504) {
    return 'The server is not available at the moment. Please try again shortly.';
  }
  return `Request failed (HTTP ${status})`;
}

async function send(method: string, path: string, payload?: unknown, header = authHeader) {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: {
        ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(header ? { Authorization: header } : {}),
      },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });
  } catch {
    throw new ApiError('Cannot reach the server. Check that the backend is running.', 0);
  }
  const body = await readBody(response);
  // A 401 on a normal call means the stored login is no longer valid (not a login attempt).
  if (response.status === 401 && header === authHeader) {
    onUnauthorized();
  }
  return { status: response.status, body };
}

/** For calls where any non-2xx answer is an error. */
async function request<T>(method: string, path: string, payload?: unknown): Promise<T> {
  const { status, body } = await send(method, path, payload);
  if (status < 200 || status >= 300) {
    throw new ApiError(errorMessage(body, status), status);
  }
  return body as T;
}

function get<T>(path: string): Promise<T> {
  return request<T>('GET', path);
}

// ---- Login ------------------------------------------------------------------

/** Checks a username/password. Resolves with the staff member, or throws. */
export async function checkLogin(header: string): Promise<StaffUser> {
  const { status, body } = await send('GET', '/api/auth/me', undefined, header);
  if (status === 401) throw new ApiError('Incorrect username or password.', 401);
  if (status !== 200) throw new ApiError(errorMessage(body, status), status);
  return body as StaffUser;
}

// ---- Customers --------------------------------------------------------------

export const customers = {
  list: (params: { search?: string; page: number; size: number }) =>
    get<Page<CustomerSummary>>(`/api/customers${query(params)}`),
  profile: (customerId: number) => get<CustomerProfile>(`/api/customers/${customerId}`),
  create: (customer: NewCustomerRequest) => request<Customer>('POST', '/api/customers', customer),
};

// ---- Accounts ---------------------------------------------------------------

export const accounts = {
  list: (params: { search?: string; status?: AccountStatus | ''; page: number; size: number }) =>
    get<Page<AccountSummary>>(`/api/accounts${query(params)}`),
  get: (accountId: string) => get<Account>(`/api/accounts/${encodeURIComponent(accountId)}`),
  history: (accountId: string, limit = 50) =>
    get<TransactionDetails[]>(`/api/accounts/${encodeURIComponent(accountId)}/transactions${query({ limit })}`),
  statement: (accountId: string, from: string, to: string) =>
    get<AccountStatement>(`/api/accounts/${encodeURIComponent(accountId)}/statement${query({ from, to })}`),
  statusHistory: (accountId: string) =>
    get<StatusChange[]>(`/api/accounts/${encodeURIComponent(accountId)}/status-history`),
  changeStatus: (accountId: string, status: AccountStatus, reason: string) =>
    request<Account>('PUT', `/api/accounts/${encodeURIComponent(accountId)}/status`, { status, reason }),
  open: (account: OpenAccountRequest) => request<OpenAccountResult>('POST', '/api/accounts', account),

  /** The account plus its owner's name, or null when the account does not exist. */
  async lookup(accountId: string): Promise<AccountSummary | null> {
    const page = await get<Page<AccountSummary>>(`/api/accounts${query({ search: accountId, page: 0, size: 5 })}`);
    return page.items.find((a) => a.accountId === accountId) ?? null;
  },
};

// ---- Transactions -----------------------------------------------------------

export interface TransactionQuery {
  status?: TransactionStatus | '';
  type?: TransactionType | '';
  category?: ErrorCategory | '';
  account?: string;
  search?: string;
  from?: string;
  to?: string;
  exceptionsOnly?: boolean;
  page: number;
  size: number;
}

export const transactions = {
  list: (params: TransactionQuery) => get<Page<TransactionDetails>>(`/api/transactions${query({ ...params })}`),
  get: (transactionId: string) => get<TransactionDetails>(`/api/transactions/${encodeURIComponent(transactionId)}`),
  audit: (transactionId: string) =>
    get<AuditTrailEntry[]>(`/api/transactions/${encodeURIComponent(transactionId)}/audit`),

  /**
   * Posts a transaction. Rejections (409, 422) and technical failures (503) still
   * return a TransactionResult, so they are outcomes, not errors.
   */
  async post(transaction: TransactionRequest): Promise<{ httpStatus: number; result: TransactionResult }> {
    const { status, body } = await send('POST', '/api/transactions', transaction);
    const isResult = body !== null && typeof body === 'object' && 'status' in body && 'transactionId' in body;
    if ([200, 409, 422, 503].includes(status) && isResult) {
      return { httpStatus: status, result: body as TransactionResult };
    }
    throw new ApiError(errorMessage(body, status), status);
  },
};

// ---- Reports ----------------------------------------------------------------

export const reports = {
  overview: () => get<Overview>('/api/reports/overview'),
  dailyActivity: (days: number) => get<DayActivity[]>(`/api/reports/daily-activity${query({ days })}`),
  channels: (days: number) => get<ChannelActivity[]>(`/api/reports/channels${query({ days })}`),
  topAccounts: (limit: number) => get<TopAccount[]>(`/api/reports/top-accounts${query({ limit })}`),
  failures: () => get<FailureGroup[]>('/api/reports/failures'),
  dailyAmounts: (from: string, to: string) => get<DailyAmount[]>(`/api/reports/daily-amounts${query({ from, to })}`),
  busyAccounts: (minTransactions: number) =>
    get<BusyAccount[]>(`/api/reports/busy-accounts${query({ minTransactions })}`),
  customerHistory: (customerId: number, limit = 100) =>
    get<HistoryLine[]>(`/api/reports/customers/${customerId}/history${query({ limit })}`),
};
