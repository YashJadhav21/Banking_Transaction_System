# Performance Results

50,000 transactions processed by 1, 5, 10 and 20 worker threads. Every run uses the same generated workload and starts from the same data.

- **Raw results:** [results.json](results.json), the output of `POST /api/simulations`
- **Reproduce:** `./scripts/run-benchmark.sh`
- **How the simulator works:** [README](../../README.md#workload-simulation-and-performance)

## Environment

| | |
|---|---|
| Machine | Windows 10 laptop, 4 logical CPUs |
| Runtime | Docker Desktop (WSL2): backend and PostgreSQL in two containers on the same machine |
| Database | PostgreSQL 16, default configuration (`synchronous_commit = on`, `fsync` to the WSL2 virtual disk) |
| Application | Java 21, Spring Boot 3.5, HikariCP pool of 25 connections, async JSON logging on (one log line per transaction) |
| Workload | Seed 42. 500 accounts at ₹50,000 each. About 30% deposits, 30% withdrawals and 40% transfers, plus 2% duplicates, 1% invalid amounts and 1% unknown accounts. 20% of account picks hit 10 "hot" accounts |

The application, database and the Docker VM all share the same 4 CPUs. Absolute numbers are therefore laptop numbers. The *shape* of the curve is what matters.

## Results

| Workers | Time (s) | **TPS** | Speed-up vs 1 | Succeeded | Rejected | Failed | Avg latency (ms) | p95 (ms) | p99 (ms) |
|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| 1  | 325.8 | **153** | 1.00× | 43,853 | 6,147 | 0 | 6.4  | 11.9  | 38.0  |
| 5  | 130.4 | **383** | 2.50× | 43,846 | 6,154 | 0 | 12.9 | 27.6  | 91.0  |
| 10 | 110.3 | **453** | 2.95× | 43,848 | 6,152 | 0 | 21.9 | 49.0  | 103.9 |
| 20 | 130.7 | **383** | 2.49× | 43,872 | 6,128 | 0 | 52.0 | 146.0 | 278.4 |

Latency is the time one transaction spends inside the engine, from validation to commit. It does not include the time a task waited in the queue for a free worker.

**Repeatability.** An earlier full run measured 143 / 368 / 443 / 465 TPS. The 1, 5 and 10 worker results agree within about 7%. At 20 workers the two runs differ (465 vs 383), and both show no real gain over 10 workers. Past 10 workers the result depends on noise, not on the number of workers.

### Where the time goes

Sampled from `pg_stat_activity` every 100 ms during each run (averages over the run):

| Workers | Busy DB sessions | …waiting for **WAL flush** (commit to disk) | …waiting for a **row lock** (avg / max) | Threads waiting for a pool connection | Lock-conflict retries | Deadlocks |
|--:|--:|--:|--:|--:|--:|--:|
| 1  | 0.65  | 0.37 | 0.0 / 0  | 0 | 0 | 0 |
| 5  | 3.40  | 2.36 | 0.1 / 2  | 0 | 0 | 0 |
| 10 | 6.33  | 4.12 | 0.5 / 4  | 0 | 0 | 0 |
| 20 | 13.49 | 7.63 | 2.7 / 11 | 0 | 0 | 0 |

### Correctness held in every run

| Check | 1 | 5 | 10 | 20 |
|---|---|---|---|---|
| Money conserved (final total = start + deposits - withdrawals) | ✅ | ✅ | ✅ | ✅ |
| Every distinct id recorded exactly once | ✅ | ✅ | ✅ | ✅ |
| Duplicates detected | 992 | 992 | 992 | 992 |
| Negative balances | 0 | 0 | 0 | 0 |
| FAILED | 0 | 0 | 0 | 0 |

Duplicates, invalid amounts (546), unknown accounts (514) and inactive accounts (1,056) are identical in every run, because the workload decides them. `INSUFFICIENT_BALANCE` varies slightly (3,020 – 3,046). With several workers the order in which withdrawals reach a nearly-empty account changes from run to run. Every outcome is still valid; the order is simply not fixed. That is the expected behaviour of a concurrent system.

## Analysis

### 1. What one transaction costs

With one worker a transaction takes about 6.4 ms. But the database is busy only 65% of the time (0.65 busy sessions). The rest is Java, the network round trips between the containers, and logging. Of the database time, more than half (0.37 of 0.65) is spent **waiting for the commit to be flushed to disk** (WAL fsync). Every committed transaction must be durable before we answer SUCCESS, and on this virtual disk that is the single biggest cost.

A success commits once. A rejection commits twice: the ledger transaction rolls back, then the failure record is committed.

### 2. 1 → 5 workers: 2.5× faster

While one session waits for its commit flush, others can run their statements. PostgreSQL also flushes several sessions' commits **in one disk write** (group commit). So the expensive part is shared. Lock waits stay near zero: with 500 accounts, five workers rarely want the same row.

### 3. 5 → 10 workers: only +18%

The gains shrink sharply. The 4 CPUs are now shared by 10 Java threads, 10 PostgreSQL backends and the Docker VM. Commit-flush waits keep growing (4.1 sessions on average). Latency almost doubles, from 12.9 to 21.9 ms.

### 4. 10 → 20 workers: no gain, much worse latency

Throughput stops growing, and in this run it dropped by 16%. Average latency more than doubled (22 → 52 ms), and p99 nearly tripled (104 → 278 ms). This is **Little's law**: throughput = transactions in flight / time per transaction. That gives 20 / 0.052 s ≈ 385 TPS, which matches what we measured. Adding workers only adds waiting. Three bottlenecks compound:

- **Commit flush (I/O):** 7.6 of the 13.5 busy sessions are waiting for the WAL flush. The disk is saturated.
- **Row-lock contention:** an average of 2.7 sessions and a peak of 11 are queued on locks. These are the 10 hot accounts: a quarter of the transactions touch them, and `SELECT … FOR UPDATE` lets only one transaction at a time change a given account. This waiting is the *price of correctness*: it is exactly what stops two withdrawals from spending the same money.
- **CPU:** 20 runnable threads plus 20 database backends on 4 CPUs means more context switching and less useful work per switch.

### 5. What was *not* the bottleneck

- **Connection pool:** no thread ever waited for a connection (the pool is 25, more than 20 workers).
- **Deadlocks and retries:** zero in all runs, even with opposite transfers on hot accounts. The deterministic lock order (smaller account id first) works.
- **Query execution:** the per-transaction queries run in under 0.5 ms on index lookups ([SQL analysis](../sql-analysis.md)).

### Diminishing returns, in one number

Throughput per worker: **153** (1), **77** (5), **45** (10), **19** (20). On this machine the sweet spot is **about 10 workers**. Beyond that, each extra thread adds only latency.

## How it could go faster (and what we would not do)

| Idea | Effect | Trade-off |
|---|---|---|
| Faster disk (NVMe, not a VM disk) | Shorter commit flush, the main cost | Hardware |
| Database on its own machine/CPUs | No CPU competition with the JVM | Infrastructure |
| Fewer round trips per transaction (e.g. merge the idempotency lookup into the insert) | Less network and CPU time | Loses the cheap early duplicate answer |
| Split hot accounts into sub-ledgers | Less lock queuing on busy accounts | More complex balance reads |
| `synchronous_commit = off` | Much faster commits | **Not acceptable for a bank:** a crash could lose transactions that were already reported as SUCCESS |

## Bug found by the benchmark

The first full run had **1 FAILED transaction out of 200,000**. The Docker VM's clock was adjusted backwards by 0.4 ms during a transaction, which broke `CHECK (completed_at >= created_at)`. The constraint caught it, the transaction was rolled back and recorded as `FAILED / SYSTEM_ERROR`, and no money moved. The fix is in the [design note](../design-note.md#8-bugs-the-50000-transaction-run-found). The final results above were measured after the fix: 0 failures.
