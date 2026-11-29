-- =============================================================================
-- EXPLAIN ANALYZE of the key queries (run after a 50,000-transaction simulation)
-- =============================================================================
--   docker compose exec -T postgres psql -U banking -d banking -f - < db/explain/explain.sql
--
-- VACUUM ANALYZE first, so that the planner has fresh statistics and the
-- visibility map is set (needed for index-only scans), as autovacuum would
-- do on a running system.
-- BUFFERS shows how many 8 kB pages were read: "shared hit" = from memory.
-- =============================================================================

VACUUM ANALYZE customer, account, transaction, transaction_audit, failed_transaction;

\echo '== Table sizes'
SELECT relname AS table_name, n_live_tup AS rows
FROM pg_stat_user_tables ORDER BY relname;


-- Q1 - hot path, once per transaction: the idempotency lookup.
\echo '== Q1: idempotency lookup (TransactionRepository.findStatus)'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT status FROM transaction WHERE transaction_id = 'SIM-42-25000';


-- Q2 - hot path: lock an account row before changing its balance.
\echo '== Q2: account lock (AccountRepository.findByIdForUpdate)'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT account_id, customer_id, account_type, balance, status
FROM account WHERE account_id = 'ACC9000001' FOR UPDATE;


-- Q3 - Report 3: daily amount by type over a date range.
\echo '== Q3: report 3, daily amount by type'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT created_at::date AS day, type, count(*) AS transactions, sum(amount) AS total_amount
FROM transaction
WHERE status = 'SUCCESS'
  AND created_at >= current_date - 7
  AND created_at <  current_date + 1
GROUP BY day, type
ORDER BY day, type;


-- Q3b - the same report over a narrow window (the last 5 seconds of data).
-- After one simulation every row is from today, so Q3 reads the whole table and a
-- sequential scan is the right choice. A narrow range shows the covering index at work.
SELECT max(created_at) - interval '5 seconds' AS window_start FROM transaction \gset
\echo '== Q3b: report 3 over a narrow time window'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT created_at::date AS day, type, count(*) AS transactions, sum(amount) AS total_amount
FROM transaction
WHERE status = 'SUCCESS'
  AND created_at >= :'window_start'
GROUP BY day, type
ORDER BY day, type;


-- Q4 - Report 5: one customer's history (5 accounts).
\echo '== Q4: report 5, customer transaction history'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
WITH customer_accounts AS (
    SELECT account_id FROM account
    WHERE customer_id = (SELECT customer_id FROM account WHERE account_id = 'ACC9000001')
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
SELECT h.*, f.reason AS failure_reason
FROM history h
LEFT JOIN failed_transaction f ON f.transaction_id = h.transaction_id
ORDER BY h.created_at DESC, h.id DESC
LIMIT 100;


-- Q5a - Report 1, first version: join first, then group by account + name.
\echo '== Q5a: report 1 (first version: join, then aggregate)'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
WITH account_activity AS (
    SELECT source_account_id AS account_id, amount
    FROM transaction WHERE status = 'SUCCESS' AND source_account_id IS NOT NULL
    UNION ALL
    SELECT destination_account_id, amount
    FROM transaction WHERE status = 'SUCCESS' AND destination_account_id IS NOT NULL
)
SELECT a.account_id, c.full_name, count(*) AS transaction_count, sum(aa.amount) AS total_volume
FROM account_activity aa
JOIN account  a ON a.account_id  = aa.account_id
JOIN customer c ON c.customer_id = a.customer_id
GROUP BY a.account_id, c.full_name
ORDER BY total_volume DESC
LIMIT 10;


-- Q5b - Report 1, final version (as in reports.sql): aggregate, take the top 10, then join.
\echo '== Q5b: report 1 (final version: aggregate, then join)'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
WITH account_activity AS (
    SELECT source_account_id AS account_id, amount
    FROM transaction WHERE status = 'SUCCESS' AND source_account_id IS NOT NULL
    UNION ALL
    SELECT destination_account_id, amount
    FROM transaction WHERE status = 'SUCCESS' AND destination_account_id IS NOT NULL
),
top_accounts AS (
    SELECT account_id, count(*) AS transaction_count, sum(amount) AS total_volume
    FROM account_activity
    GROUP BY account_id
    ORDER BY total_volume DESC
    LIMIT 10
)
SELECT t.account_id, c.full_name, t.transaction_count, t.total_volume
FROM top_accounts t
JOIN account  a ON a.account_id  = t.account_id
JOIN customer c ON c.customer_id = a.customer_id
ORDER BY t.total_volume DESC;


-- Q6 - Report 2: failures grouped by reason.
\echo '== Q6: report 2, failures grouped by reason'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT t.status, f.error_category, count(*) AS transactions
FROM failed_transaction f
JOIN transaction t ON t.transaction_id = f.transaction_id
GROUP BY t.status, f.error_category
ORDER BY transactions DESC;
