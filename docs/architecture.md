# Architecture

The diagrams below are Mermaid, which GitHub renders directly. Class names match the code under
[`backend/src/main/java/com/banking/txn`](../backend/src/main/java/com/banking/txn).
For the reasons behind the design, see the [design note](design-note.md). For the tables, see the [ER diagram](er-diagram.md).

## 1. System overview

Three containers started by `docker compose up`. Every request, from a person or from the simulator,
goes through the same transaction service, so the same rules, locks and audit apply to both.

```mermaid
flowchart LR
    staff["Bank staff<br/>(browser)"]
    tools["API clients<br/>curl, Swagger UI"]
    bench["scripts/run-benchmark.sh"]

    subgraph compose["Docker Compose"]
        direction LR
        fe["<b>frontend</b> :3000<br/>nginx<br/>React staff console"]
        be["<b>backend</b> :8080<br/>Spring Boot 3.5, Java 21<br/>REST API + transaction engine<br/>+ workload simulator"]
        db[("<b>postgres</b> :5432<br/>PostgreSQL 16<br/>Flyway migrations")]
    end

    logs["stdout<br/>JSON logs"]

    staff -->|HTTPS pages| fe
    fe -->|"/api/* proxy<br/>HTTP Basic"| be
    tools -->|REST + HTTP Basic| be
    bench -->|"POST /api/simulations<br/>(supervisor)"| be
    be -->|"JDBC, HikariCP pool (25)"| db
    be --> logs
```

| Container | Responsibility |
|---|---|
| `frontend` | Serves the built React app. Forwards `/api/*` to the backend, so the browser sees one origin (no CORS). |
| `backend` | Authentication, validation, money movement, reports and the simulator. Keeps no state between requests. |
| `postgres` | The single source of truth. Constraints (`balance >= 0`, unique `transaction_id`) still protect the data if the application has a bug. |

## 2. Backend layers

```mermaid
flowchart TB
    req(["HTTP request"]) --> sec

    subgraph web["Web layer"]
        sec["SecurityConfig<br/>HTTP Basic, roles TELLER / SUPERVISOR"] --> mdc["CurrentUserLogFilter<br/>puts the user in the log context"]
        mdc --> ctrl["Controllers<br/>Transaction · Account · Customer<br/>Report · Simulation · Auth"]
        ctrl -.->|exceptions| eh["GlobalExceptionHandler<br/>ConsoleExceptionHandler<br/>→ status + problem details"]
    end

    subgraph svc["Service layer"]
        ts["TransactionService<br/>validate → idempotency check → retry loop"]
        val["TransactionValidator"]
        led["LedgerService<br/><b>@Transactional</b><br/>lock · claim id · check · update · audit"]
        rec["TransactionRecorder<br/><b>@Transactional</b> (its own transaction)<br/>records REJECTED / FAILED"]
        other["AccountService · CustomerService<br/>StatementService (REPEATABLE READ, read-only)"]
        sim["SimulationService<br/>WorkloadGenerator · DatabaseLoadSampler<br/>fixed thread pool"]
    end

    subgraph data["Data layer (JdbcTemplate, hand-written SQL)"]
        repos["AccountRepository · TransactionRepository<br/>AuditRepository · CustomerRepository<br/>AccountStatusHistoryRepository · StatementRepository<br/>*QueryRepository · ReportRepository"]
    end

    db[("PostgreSQL")]

    ctrl --> ts & other
    ctrl --> sim
    sim -->|"N worker threads"| ts
    ts --> val
    ts --> led
    ts -->|on failure| rec
    other --> ts
    led & rec & other --> repos
    repos --> db

    log["LogContext (MDC)<br/>transactionId · operation · accounts · thread · user"]
    ts -.-> log
```

Rules that keep it simple to reason about:

- **Controllers** only map HTTP to calls and results. They hold no business logic.
- **`TransactionService` is not transactional.** It decides what to do: validate, check for a duplicate, retry on lock conflict. Each attempt calls `LedgerService.execute()`, which is exactly one database transaction.
- **Failures are recorded outside the failed transaction.** After the ledger transaction has rolled back, `TransactionService` (which has no transaction of its own) calls `TransactionRecorder`, whose `@Transactional` method therefore starts a fresh transaction. So a rejected or failed request is always stored with its reason. A duplicate id only adds a `DUPLICATE_ATTEMPT` audit row to the original transaction.
- Opening an account with an initial deposit posts that deposit through `TransactionService` too. Money only enters an account through the engine.

## 3. One transfer, step by step

```mermaid
sequenceDiagram
    autonumber
    actor C as Teller / client
    participant API as TransactionController
    participant TS as TransactionService
    participant L as LedgerService (one DB transaction)
    participant DB as PostgreSQL
    participant R as TransactionRecorder (new transaction)

    C->>API: POST /api/transactions {transactionId, TRANSFER, A→B, amount}
    API->>TS: process(request)
    TS->>TS: validate (amount > 0, 2 decimals, A ≠ B)
    TS->>DB: already have this transactionId?
    alt duplicate
        TS-->>C: 409 DUPLICATE_TRANSACTION (no money moves)
    end
    TS->>L: execute(request), attempt 1..3
    L->>DB: BEGIN
    L->>DB: SELECT … FOR UPDATE, smaller account id first
    L->>DB: INSERT transaction … ON CONFLICT DO NOTHING (claims the id)
    L->>L: both active? enough balance?
    L->>DB: UPDATE balances (debit A, credit B)
    L->>DB: INSERT transaction_audit (balances after)
    L->>DB: COMMIT
    L-->>TS: SUCCESS
    TS-->>C: 200 SUCCESS

    Note over L,DB: Business rule broken → exception → ROLLBACK.<br/>Lock timeout or deadlock → ROLLBACK, then retry (up to 3 attempts).
    TS->>R: record REJECTED / FAILED with reason
    R->>DB: INSERT transaction + failed_transaction + audit, COMMIT
    TS-->>C: 422 REJECTED or 503 FAILED, with reason
```

Why this cannot corrupt balances or move money twice:

| Risk | Protection |
|---|---|
| Two threads update the same balance | Row lock (`FOR UPDATE`): the second thread waits until the first commits, then reads the new balance. |
| Two opposite transfers lock in opposite order (deadlock) | Locks are always taken in account-id order. PostgreSQL deadlock detection plus the retry loop handle anything left. |
| The same `transactionId` arrives twice at the same moment | The idempotency check catches it, and so does `UNIQUE (transaction_id)` with `ON CONFLICT DO NOTHING` inside the locked transaction. |
| A failure halfway through a transfer | Debit, credit and audit are in one transaction, so a rollback undoes all of them (see `RollbackTest`). |
| A bug that tries to overdraw | `CHECK (balance >= 0)` in the database rejects the commit. |

## 4. Concurrency model (simulator)

```mermaid
flowchart LR
    gen["WorkloadGenerator<br/>seeded, repeatable mix<br/>incl. duplicates, invalid,<br/>hot accounts"] --> tasks["50,000 tasks"]
    tasks --> pool

    subgraph pool["ExecutorService: fixed pool of N workers (1 / 5 / 10 / 20)"]
        w1["worker-1"]
        w2["worker-2"]
        wn["worker-N"]
    end

    pool --> ts["TransactionService<br/>(same code path as the REST API)"]
    ts --> hikari["HikariCP<br/>max 25 connections"]
    hikari --> pg[("PostgreSQL<br/>row locks, WAL")]

    sampler["DatabaseLoadSampler<br/>samples pg_stat_activity:<br/>busy sessions, lock waits,<br/>WAL flush waits"] -.-> pg
    pool --> check["after the run:<br/>total money conserved?<br/>every request recorded?"]
```

- The thread pool is **bounded**. More workers than connections would only queue on the pool. Results and the bottleneck analysis are in [`docs/performance/`](performance/README.md).
- Throughput stops improving once workers wait on the same row locks (hot accounts) and on WAL flushes at commit. The sampler measures both, so the explanation rests on measurements, not guesses.

## 5. Security and roles

| Role | Can |
|---|---|
| `TELLER` | Customers, accounts, post transactions, statements, enquiries, exception queue, dashboard figures (`/api/reports/overview`, `daily-activity`, `channels`) |
| `SUPERVISOR` (branch manager) | Everything a teller can, plus the five management reports (all other `/api/reports/**`), change account status (`PUT /api/accounts/{id}/status`) and run simulations (`/api/simulations/**`) |

Roles are enforced on the server in `SecurityConfig` (a teller gets `403`); the console only hides what the user may not open (`RequireSupervisor`, `supervisorOnly` modules). `SecurityTest` checks both sides.

The API is stateless: HTTP Basic on every request, no session and no cookies, so CSRF protection is not needed. `/actuator/health` and Swagger are public.
Every log line carries the user, so an action can be traced to the staff member who made it.
