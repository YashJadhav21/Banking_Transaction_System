-- =============================================================================
-- Reporting queries (PostgreSQL 16)
-- =============================================================================
-- Run all of them with psql (parameters have defaults below, override with -v):
--
--   docker compose exec -T postgres psql -U banking -d banking -f - < db/reports/reports.sql
--   ... -v customer_id=3 -v min_transactions=500 -v from_date=2026-01-01 -v to_date=2027-01-01
--
-- Conventions
--   * "Volume" counts only SUCCESS transactions: rejected/failed ones moved no money.
--   * An account takes part in a transaction as source (money out) or destination
--     (money in). A transfer therefore counts for both of its accounts.
--   * Dates are calendar days in the session time zone (UTC in the container).
-- =============================================================================

\if :{?customer_id}      \else \set customer_id 1          \endif
\if :{?min_transactions} \else \set min_transactions 300   \endif
\if :{?from_date}        \else \set from_date '2000-01-01' \endif
\if :{?to_date}          \else \set to_date '2100-01-01'   \endif


-- -----------------------------------------------------------------------------
-- Report 1: Top 10 accounts by transaction volume
-- -----------------------------------------------------------------------------
-- Every account appearance (as source or destination) becomes one row, then we
-- group by account. UNION ALL (not UNION) because duplicates are real activity.
-- Aggregate first, join later: grouping by account_id alone turns ~60,000 rows
-- into one row per account, and only the top 10 are joined to account/customer.
-- (Joining first and grouping by account_id + full_name made PostgreSQL sort all
-- 60,000 joined rows and spill to disk; see docs/sql-analysis.md.)
\echo '== Report 1: Top 10 accounts by transaction volume'
WITH account_activity AS (
    SELECT source_account_id AS account_id, amount
    FROM transaction
    WHERE status = 'SUCCESS' AND source_account_id IS NOT NULL
    UNION ALL
    SELECT destination_account_id, amount
    FROM transaction
    WHERE status = 'SUCCESS' AND destination_account_id IS NOT NULL
),
top_accounts AS (
    SELECT account_id,
           count(*)     AS transaction_count,
           sum(amount)  AS total_volume
    FROM account_activity
    GROUP BY account_id
    ORDER BY total_volume DESC
    LIMIT 10
)
SELECT t.account_id,
       c.full_name,
       t.transaction_count,
       t.total_volume
FROM top_accounts t
JOIN account  a ON a.account_id  = t.account_id
JOIN customer c ON c.customer_id = a.customer_id
ORDER BY t.total_volume DESC;


-- -----------------------------------------------------------------------------
-- Report 2: Failed transactions grouped by reason
-- -----------------------------------------------------------------------------
-- failed_transaction holds the final category and reason of every REJECTED or
-- FAILED transaction. The window function gives each group's share of the total.
\echo '== Report 2: Failed transactions grouped by reason'
SELECT t.status,
       f.error_category,
       count(*)                                            AS transactions,
       round(100.0 * count(*) / sum(count(*)) OVER (), 2)  AS pct_of_all_failures,
       sum(t.amount)                                       AS attempted_amount,
       min(f.failed_at)                                    AS first_seen,
       max(f.failed_at)                                    AS last_seen
FROM failed_transaction f
JOIN transaction t ON t.transaction_id = f.transaction_id
GROUP BY t.status, f.error_category
ORDER BY transactions DESC;

-- Duplicate submissions never get their own transaction row (the id is taken),
-- so they are counted from the audit trail instead.
\echo '== Report 2b: Duplicate submissions (from the audit trail)'
SELECT count(*)                       AS duplicate_attempts,
       count(DISTINCT transaction_id) AS distinct_transaction_ids
FROM transaction_audit
WHERE event = 'DUPLICATE_ATTEMPT';


-- -----------------------------------------------------------------------------
-- Report 3: Daily transaction amount by type
-- -----------------------------------------------------------------------------
-- Served by idx_transaction_created_type (created_at, type) INCLUDE (amount, status):
-- the date range is the leading column and every other column read is in the
-- index, so PostgreSQL can answer it with an index-only scan.
\echo '== Report 3: Daily transaction amount by type'
SELECT created_at::date  AS day,
       type,
       count(*)          AS transactions,
       sum(amount)       AS total_amount
FROM transaction
WHERE status = 'SUCCESS'
  AND created_at >= :'from_date'::date
  AND created_at <  :'to_date'::date
GROUP BY day, type
ORDER BY day, type;


-- -----------------------------------------------------------------------------
-- Report 4: Accounts with more than N transactions
-- -----------------------------------------------------------------------------
-- Counts every recorded transaction (any status) the account took part in, and
-- shows how many of them succeeded.
\echo '== Report 4: Accounts with more than' :min_transactions 'transactions'
WITH account_activity AS (
    SELECT source_account_id AS account_id, status
    FROM transaction WHERE source_account_id IS NOT NULL
    UNION ALL
    SELECT destination_account_id, status
    FROM transaction WHERE destination_account_id IS NOT NULL
)
SELECT account_id,
       count(*)                                    AS transaction_count,
       count(*) FILTER (WHERE status = 'SUCCESS')  AS succeeded
FROM account_activity
GROUP BY account_id
HAVING count(*) > :min_transactions
ORDER BY transaction_count DESC;


-- -----------------------------------------------------------------------------
-- Report 5: Customer transaction history
-- -----------------------------------------------------------------------------
-- All transactions on any of the customer's accounts, newest first, with the
-- direction seen from that account and the failure reason if there was one.
-- A transfer between two of the customer's own accounts appears twice: once as
-- DEBIT and once as CREDIT, which is how a bank statement shows it.
--
-- Written as a UNION ALL of the two sides so each side can use its own index
-- (idx_transaction_source_created / idx_transaction_destination_created).
\echo '== Report 5: Transaction history of customer' :customer_id
WITH customer_accounts AS (
    SELECT account_id FROM account WHERE customer_id = :customer_id
),
history AS (
    SELECT t.id, t.created_at, t.transaction_id, t.type, ca.account_id,
           'DEBIT' AS direction, t.amount, t.status
    FROM customer_accounts ca
    JOIN transaction t ON t.source_account_id = ca.account_id
    UNION ALL
    SELECT t.id, t.created_at, t.transaction_id, t.type, ca.account_id,
           'CREDIT', t.amount, t.status
    FROM customer_accounts ca
    JOIN transaction t ON t.destination_account_id = ca.account_id
)
SELECT h.created_at,
       h.transaction_id,
       h.type,
       h.account_id,
       h.direction,
       h.amount,
       h.status,
       f.reason AS failure_reason
FROM history h
LEFT JOIN failed_transaction f ON f.transaction_id = h.transaction_id
ORDER BY h.created_at DESC, h.id DESC
LIMIT 100;
