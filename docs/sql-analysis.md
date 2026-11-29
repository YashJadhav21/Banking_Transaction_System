# SQL Analysis: Reports and EXPLAIN ANALYZE

- **Queries:** [db/reports/reports.sql](../db/reports/reports.sql) (the five reports) and [db/explain/explain.sql](../db/explain/explain.sql)
- **Raw output:** [reports-output.txt](performance/reports-output.txt) and [explain-output.txt](performance/explain-output.txt)
- **Data:** the database right after the 20-worker benchmark run. That is 49,001 transaction rows, 50,000 audit rows, 5,129 failure rows and 1,500 accounts. `VACUUM ANALYZE` was run first, as autovacuum would on a live system.

All plans below are `EXPLAIN (ANALYZE, BUFFERS)`. "shared hit" counts the 8 kB pages read from memory.

## Summary

| # | Query | Plan | Time | Verdict |
|---|---|---|--:|---|
| Q1 | Idempotency lookup (every transaction) | Index Scan `uq_transaction_transaction_id` | 0.09 ms | ✅ 3 pages |
| Q2 | Account lock `FOR UPDATE` (every transaction) | Index Scan `pk_account` + LockRows | 0.47 ms | ✅ 5 pages |
| Q3 | Report 3, full range | Seq Scan | 144 ms | ✅ correct choice (range = whole table) |
| Q3b | Report 3, narrow range | **Index Only Scan** `idx_transaction_created_type`, 0 heap fetches | 4.3 ms | ✅ covering index works |
| Q4 | Report 5, customer history | Bitmap Index Scans on both partial indexes | 53 ms | ✅ index per side |
| Q5a | Report 1, first version | Hash joins + **sort spilled to disk** | 908 ms | ❌ rewritten |
| Q5b | Report 1, final version | Parallel aggregate, then 10 PK lookups | 227 ms | ✅ **4× faster**, no spill |
| Q6 | Report 2, failures by reason | Hash Join + HashAggregate | 68 ms | ✅ fine at this size |

## Q1: idempotency lookup

```sql
SELECT status FROM transaction WHERE transaction_id = 'SIM-42-25000';
```
```
Index Scan using uq_transaction_transaction_id on transaction (actual time=0.041..0.042 rows=0)
  Buffers: shared hit=3
Execution Time: 0.090 ms
```
The UNIQUE constraint on `transaction_id` is also the index this lookup needs. Three pages (the B-tree root, a branch and a leaf) answer "seen this id before?" in under 0.1 ms. It runs once per transaction, so it has to be this cheap. The constraint gives us correctness and speed from the same index.

## Q2: locking an account

```sql
SELECT ... FROM account WHERE account_id = 'ACC9000001' FOR UPDATE;
```
```
LockRows (actual time=0.163..0.365 rows=1)
  ->  Index Scan using pk_account on account (actual time=0.058..0.257 rows=1)
Execution Time: 0.466 ms
```
A primary-key lookup plus `LockRows`, which locks exactly the one row. No other account is blocked. This is why pessimistic locking scales across 500 accounts and only queues on the hot ones (see [performance](performance/README.md)).

## Q3 / Q3b: report 3, daily amount by type (the covering index)

`idx_transaction_created_type ON transaction (created_at, type) INCLUDE (amount, status)`

**Q3: date range covering all the data.** Every row in this data set was created today, so the range matches 100% of the table:
```
Seq Scan on transaction (rows=43872)  Rows Removed by Filter: 5129
Execution Time: 144.437 ms
```
The planner correctly chooses a sequential scan. If you need every row anyway, reading the table in order is cheaper than walking an index.

**Q3b: the last 5 seconds only.** This is what the report looks like on a real system with months of history, when you ask for a few days:
```
Index Only Scan using idx_transaction_created_type on transaction (rows=1782)
  Index Cond: (created_at >= '2026-11-28 13:38:31.390358+00')
  Heap Fetches: 0
  Buffers: shared hit=17
Execution Time: 4.276 ms
```
`Index Only Scan` with `Heap Fetches: 0` means the table was never touched: `type`, `amount` and `status` all come from the index (that is what `INCLUDE` is for). 17 pages, 4 ms.

## Q4: report 5, customer transaction history

```
Index Scan using idx_account_customer_id on account     (the customer's 5 accounts)
Nested Loop
  ->  Bitmap Index Scan on idx_transaction_source_created       (loops=5, 735 rows each)
Nested Loop
  ->  Bitmap Index Scan on idx_transaction_destination_created  (loops=5, 724 rows each)
Sort  Sort Method: top-N heapsort  Memory: 51kB
Execution Time: 52.595 ms
```
- `idx_account_customer_id` finds the customer's accounts. PostgreSQL does not index foreign keys by itself, so we created this one.
- The query is written as a `UNION ALL` of "money out" and "money in". That way **each side uses its own partial index**. An `OR` join condition would make that much harder for the planner.
- `top-N heapsort` keeps only the 100 newest rows in memory (51 kB) instead of sorting all 7,297.
- The cost is about 7,300 matching rows, because these are hot accounts with about 1,450 transactions each. A normal customer has far fewer, so the query gets proportionally cheaper.

## Q5a → Q5b: report 1, top 10 accounts by volume (an optimisation)

**First version:** join the 60,706 activity rows to `account` and `customer`, then `GROUP BY account_id, full_name`:
```
Sort  Sort Key: a.account_id, c.full_name  (rows=60706)
      Sort Method: external merge  Disk: 3080kB      <-- spilled to disk
Execution Time: 908.082 ms
```
The sort of 60,706 wide joined rows did not fit in `work_mem` (4 MB by default), so PostgreSQL wrote it to temporary files.

**Final version:** group by `account_id` first, keep the top 10, *then* join:
```
Partial HashAggregate (Workers Launched: 2)  Memory Usage: 313kB
Finalize GroupAggregate (rows=490)
Limit (rows=10)
  ->  Index Scan using pk_account on account   (loops=10)
  ->  Index Scan using pk_customer on customer (loops=10)
Execution Time: 226.507 ms
```
Aggregating first shrinks 60,706 rows to 490 in memory, and PostgreSQL could even split the work across 2 parallel workers. Only 10 rows are then joined, using primary-key lookups. The result is identical and **4× faster, with no disk spill**. The lesson: reduce rows before joining. The remaining cost is reading every successful transaction. That is inherent to an "all-time" report; for a dashboard you would add a date range or keep running totals.

## Q6: report 2, failures grouped by reason

```
Hash Join  (Seq Scan on transaction 49001 rows, Hash of failed_transaction 5129 rows)
HashAggregate  Group Key: t.status, f.error_category  (rows=4)
Execution Time: 68.244 ms
```
The planner could look up each of the 5,129 failures by `transaction_id` (index nested loop). It decided that one sequential pass over the 738-page table, plus a hash, is cheaper. At about 10% failures that is reasonable. `idx_failed_transaction_category` would be used by a report filtered on one category.

## Report numbers reconcile

The reports agree with the simulator's own counts for the same run:

| | Simulator response counts | Database (reports) |
|---|--:|--:|
| Succeeded | 43,872 | 43,872 (report 3: 14,137 + 16,834 + 12,901) |
| Insufficient balance | 3,020 | 3,020 |
| Account inactive | 1,056 | 1,056 |
| Account not found | 514 | 514 |
| Invalid amount | 546 | 539 |
| Duplicates | 992 | 999 duplicate-attempt audit rows |

The 7-row difference is the same in both directions. Those 7 were *resubmissions of an invalid request*. The brief's lifecycle validates before checking idempotency, so the repeat got the same "invalid amount" answer. Its id was already taken, though, so the database recorded it as a `DUPLICATE_ATTEMPT` on the original. Either way no money moved, and both records are correct.
