-- =============================================================================
-- Demo transaction history - runtime only, like V100 (tests do not load it).
--
-- 6,000 transactions spread over the last 90 days on the 1,000 demo accounts, so
-- the staff console, statements and reports show realistic history from the very
-- first start. Deterministic (no random()): every environment gets the same data.
--
--   * about 30% deposits, 30% withdrawals, 40% transfers, all four channels
--   * rejections of every kind (unknown account, invalid amount, inactive account,
--     insufficient balance) and a few technical failures, each with its reason
--   * account balances are updated by every successful transaction, and each
--     audit row carries the real balance after that transaction
--
-- Why balances can never go negative here: account n is the "a" side of exactly
-- 6 rows (37 and 1000 share no factor), at most 6 debits of at most 1,000.00,
-- while every demo account starts with at least 10,000.00. CHECK (balance >= 0)
-- would make this migration fail if that reasoning were wrong.
--
-- Note: the performance simulator deletes all transaction history before each run.
-- `docker compose down -v` followed by `docker compose up` restores this demo data.
-- =============================================================================

-- 1. Generate the requests and decide each outcome. ------------------------------
CREATE TEMPORARY TABLE demo_txn AS
WITH base AS (
    SELECT n,
           'DEMO-' || lpad(n::text, 6, '0')                                   AS transaction_id,
           CASE WHEN n % 10 < 3 THEN 'DEPOSIT'
                WHEN n % 10 < 6 THEN 'WITHDRAWAL'
                ELSE 'TRANSFER' END                                           AS type,
           ((10000 + (n * 7919) % 90001) / 100.0)::NUMERIC(19,2)              AS amount,   -- 100.00 .. 1,000.00
           1 + (n * 37) % 1000                                                AS a,        -- main account number
           1 + (n * 113 + 7) % 1000                                           AS b,        -- transfer destination
           (ARRAY['BRANCH', 'ATM', 'INTERNET', 'MOBILE', 'UPI'])[1 + (n * 7) % 5] AS channel,
           -- one transaction about every 21.6 minutes, oldest first, ending now
           date_trunc('minute', now()) - make_interval(mins => (90 * 24 * 60 * (6000 - n)) / 6000) AS created_at
    FROM generate_series(1, 6000) AS g(n)
),
classified AS (
    SELECT base.*,
           CASE
               WHEN n % 131 = 0                                    THEN 'ACCOUNT_NOT_FOUND'
               WHEN n % 89 = 0                                     THEN 'INVALID_TRANSACTION'
               WHEN a % 50 = 0 OR (type = 'TRANSFER' AND b % 50 = 0) THEN 'ACCOUNT_INACTIVE'   -- every 50th account is INACTIVE
               WHEN n % 97 = 0 AND type <> 'DEPOSIT'               THEN 'INSUFFICIENT_BALANCE'
               WHEN n % 1201 = 0                                   THEN 'CONCURRENCY_CONFLICT'
           END AS error_category
    FROM base
)
SELECT n, transaction_id, type, channel, created_at,
       created_at + (5 + n % 60) * INTERVAL '1 millisecond'                   AS completed_at,
       CASE error_category WHEN 'INVALID_TRANSACTION'  THEN -amount
                           WHEN 'INSUFFICIENT_BALANCE' THEN 250000.00
                           ELSE amount END                                    AS amount,
       -- account columns as the engine stores them: NULL when the account does not exist
       CASE WHEN type = 'DEPOSIT' OR error_category = 'ACCOUNT_NOT_FOUND' THEN NULL
            ELSE 'ACC' || lpad(a::text, 6, '0') END                           AS source_account_id,
       CASE WHEN type = 'WITHDRAWAL' THEN NULL
            WHEN type = 'DEPOSIT' AND error_category = 'ACCOUNT_NOT_FOUND' THEN NULL
            WHEN type = 'DEPOSIT' THEN 'ACC' || lpad(a::text, 6, '0')
            ELSE 'ACC' || lpad(b::text, 6, '0') END                           AS destination_account_id,
       CASE WHEN error_category IS NULL THEN 'SUCCESS'
            WHEN error_category = 'CONCURRENCY_CONFLICT' THEN 'FAILED'
            ELSE 'REJECTED' END                                               AS status,
       error_category,
       -- same wording as the engine's exceptions
       CASE error_category
           WHEN 'ACCOUNT_NOT_FOUND'    THEN CASE WHEN type = 'DEPOSIT' THEN 'Destination' ELSE 'Source' END || ' account does not exist'
           WHEN 'INVALID_TRANSACTION'  THEN 'Amount must be greater than zero'
           WHEN 'ACCOUNT_INACTIVE'     THEN CASE WHEN type <> 'DEPOSIT' AND a % 50 = 0 THEN 'Source' ELSE 'Destination' END || ' account is INACTIVE'
           WHEN 'INSUFFICIENT_BALANCE' THEN 'Insufficient balance for amount 250000.00'
           WHEN 'CONCURRENCY_CONFLICT' THEN 'Could not lock the accounts after 3 attempts'
       END                                                                    AS reason
FROM classified;

-- 2. Transactions, oldest first (so identity ids follow time). -------------------
INSERT INTO transaction (transaction_id, type, amount, source_account_id, destination_account_id,
                         channel, status, created_at, completed_at)
SELECT transaction_id, type, amount, source_account_id, destination_account_id,
       channel, status, created_at, completed_at
FROM demo_txn
ORDER BY n;

-- 3. Failure details, with the request as it was received. ----------------------
INSERT INTO failed_transaction (transaction_id, error_category, reason, request_payload, failed_at)
SELECT transaction_id, error_category, reason,
       jsonb_build_object(
           'transactionId', transaction_id,
           'type', type,
           'amount', amount,
           'channel', channel,
           'sourceAccount', CASE WHEN error_category = 'ACCOUNT_NOT_FOUND' AND type <> 'DEPOSIT'
                                 THEN 'ACC0000000' ELSE source_account_id END,
           'destinationAccount', CASE WHEN error_category = 'ACCOUNT_NOT_FOUND' AND type = 'DEPOSIT'
                                      THEN 'ACC0000000' ELSE destination_account_id END),
       completed_at
FROM demo_txn
WHERE status <> 'SUCCESS';

-- 4. Balance after every successful transaction, per account. --------------------
-- One row per account touched (a transfer touches two). The running total of the
-- changes, added to the account's starting balance, is the balance after each row.
CREATE TEMPORARY TABLE demo_movement AS
SELECT n, side, m.account_id, delta,
       acc.balance + SUM(delta) OVER (PARTITION BY m.account_id ORDER BY n) AS balance_after
FROM (
    SELECT n, 'SOURCE' AS side, source_account_id AS account_id, -amount AS delta
    FROM demo_txn WHERE status = 'SUCCESS' AND source_account_id IS NOT NULL
    UNION ALL
    SELECT n, 'DESTINATION', destination_account_id, amount
    FROM demo_txn WHERE status = 'SUCCESS' AND destination_account_id IS NOT NULL
) m
JOIN account acc ON acc.account_id = m.account_id;

-- 5. Audit trail: one row per transaction, plus some duplicate submissions. ------
INSERT INTO transaction_audit (transaction_id, event, thread_name, attempt, duration_ms,
                               source_balance_after, destination_balance_after, details, created_at)
SELECT d.transaction_id, d.status, 'seed-loader',
       CASE WHEN d.status = 'FAILED' THEN 3 ELSE 1 END,
       (3 + d.n % 40) + 0.125,
       s.balance_after, t.balance_after,
       d.reason,
       d.completed_at
FROM demo_txn d
LEFT JOIN demo_movement s ON s.n = d.n AND s.side = 'SOURCE'
LEFT JOIN demo_movement t ON t.n = d.n AND t.side = 'DESTINATION'
ORDER BY d.n;

INSERT INTO transaction_audit (transaction_id, event, thread_name, attempt, duration_ms, details, created_at)
SELECT transaction_id, 'DUPLICATE_ATTEMPT', 'seed-loader', 1, 1.500,
       'Duplicate request ignored; balances not changed',
       completed_at + INTERVAL '2 minutes'
FROM demo_txn
WHERE status = 'SUCCESS' AND n % 211 = 0;

-- 6. Current balances include every successful transaction. ---------------------
UPDATE account acc
SET balance = acc.balance + net.total, updated_at = now()
FROM (SELECT account_id, SUM(delta) AS total FROM demo_movement GROUP BY account_id) net
WHERE acc.account_id = net.account_id;

-- 7. The inactive demo accounts were frozen by a supervisor 120 days ago. --------
INSERT INTO account_status_history (account_id, old_status, new_status, reason, changed_by, changed_at)
SELECT account_id, 'ACTIVE', 'INACTIVE', 'KYC documents expired', 'supervisor', now() - INTERVAL '120 days'
FROM account
WHERE status = 'INACTIVE' AND account_id LIKE 'ACC0%';

DROP TABLE demo_movement;
DROP TABLE demo_txn;
