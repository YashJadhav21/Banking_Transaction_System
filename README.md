# Banking Transaction Processing System

A multi-threaded Java transaction engine for deposits, withdrawals and transfers that stays correct under concurrent load, never processes a transaction twice, and leaves a complete audit trail.

> **Status:** work in progress. The transaction engine, REST API, 50,000-transaction simulator with performance results, reporting SQL and EXPLAIN analysis are done; the staff console (login, customers, accounts, statements, exceptions, reports) is done. See [Roadmap](#roadmap).

## Tech stack

| Layer | Choice |
|---|---|
| Language / build | Java 21, Maven (wrapper included) |
| Framework | Spring Boot 3.5 |
| Data access | Spring `JdbcTemplate` with hand-written SQL (no ORM), HikariCP |
| Database | PostgreSQL 16, schema managed by Flyway |
| Concurrency | Bounded `ExecutorService`; pessimistic row locks (`SELECT … FOR UPDATE`) in deterministic order |
| Logging | SLF4J + Logback, JSON output (logstash-logback-encoder), MDC context |
| Testing | JUnit 5, AssertJ, Mockito, Testcontainers (real PostgreSQL) |
| Extras | Spring Boot Actuator + Micrometer, OpenAPI / Swagger UI |
| Frontend | React 18 + Vite + TypeScript, served by nginx |
| Security | Spring Security, HTTP Basic, roles TELLER and SUPERVISOR |

## Quick start

**Prerequisite:** Docker Desktop (or Docker Engine with Compose v2).

```bash
docker compose up --build
```

This starts PostgreSQL, runs the schema migration and demo seed data, and starts the backend.

| What | URL |
|---|---|
| Staff console | http://localhost:3000 |
| Health | http://localhost:8080/actuator/health |
| Swagger UI | http://localhost:8080/swagger-ui.html |
| PostgreSQL | `localhost:5432`, database / user / password: `banking` |

If port 8080 or 5432 is already in use, pick other ports:

```bash
BACKEND_PORT=8081 POSTGRES_PORT=5433 docker compose up --build
```

(or copy `.env.example` to `.env` and edit it).

To reset the database to the original seed state:

```bash
docker compose down -v && docker compose up --build
```

## Local development

Requires JDK 21 and Docker.

```bash
docker compose up -d postgres               # database only
cd backend
./mvnw spring-boot:run -Dspring-boot.run.profiles=dev   # human-readable logs
```

On Windows use `mvnw.cmd` instead of `./mvnw`.

### Running tests

```bash
cd backend
./mvnw verify
```

Tests start their own throw-away PostgreSQL 16 container through Testcontainers, so Docker must be running. An in-memory database is deliberately not used: locking and constraint behaviour must match production.

## Project structure

```
.
├── backend/                  Spring Boot application
│   ├── src/main/java/...     application code
│   ├── src/main/resources/   application.yml, logback-spring.xml
│   ├── src/test/java/...     unit + integration tests (Testcontainers)
│   └── Dockerfile
├── frontend/                 React staff console (Vite, nginx Dockerfile)
├── db/
│   ├── migration/            schema DDL (Flyway V1..V99)
│   ├── seed/                 deterministic demo data (Flyway V100+, runtime only)
│   ├── reports/              the five reporting queries
│   └── explain/              EXPLAIN ANALYZE script
├── docs/                     ER diagram, design note, SQL analysis, performance results
├── scripts/                  run-benchmark.sh
├── docker-compose.yml
└── .env.example
```

## Database

Five tables: `customer`, `account`, `transaction`, `transaction_audit`, `failed_transaction`.
See the [ER diagram and constraint/index rationale](docs/er-diagram.md) and the DDL in [`db/migration/V1__create_schema.sql`](db/migration/V1__create_schema.sql).

Highlights:

- `CHECK (balance >= 0)` on accounts: the database itself refuses negative balances.
- `UNIQUE (transaction_id)`: the idempotency key; duplicate requests can never move money twice.
- Status model: `SUCCESS`, `REJECTED` (business rule refused it), `FAILED` (technical problem). `PENDING` is allowed by the schema but reserved for a future asynchronous mode.
- Indexes are justified by the reporting and history queries they serve.

Demo seed: 200 customers, 1,000 accounts (`ACC000001`–`ACC001000`), every 50th account inactive.

## API

All endpoints are also browsable in Swagger UI (`/swagger-ui.html`).

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/transactions` | Process a deposit, withdrawal or transfer |
| `GET` | `/api/transactions/{transactionId}` | Stored transaction with status and failure reason |
| `GET` | `/api/accounts/{accountId}` | Account and current balance |
| `POST` | `/api/simulations` | Run the workload simulator (see below). **Deletes all transaction history.** |
| `GET` | `/api/simulations/latest` | Results of the most recent simulation |
| `POST` | `/api/customers` | Register a customer |
| `GET` | `/api/customers`, `/api/customers/{id}` | Customer search (paged) and profile |
| `POST` | `/api/accounts` | Open an account, optional opening deposit |
| `GET` | `/api/accounts`, `/api/accounts/{id}/transactions` | Account search (paged) and history |
| `GET` | `/api/accounts/{id}/statement?from=&to=` | Statement with running balance (consistent snapshot) |
| `PUT` | `/api/accounts/{id}/status` | Change status (supervisor only, reason required) |
| `GET` | `/api/accounts/{id}/status-history` | Status change history |
| `GET` | `/api/transactions` | Search with filters, paged |
| `GET` | `/api/transactions/{id}/audit` | Audit trail of one transaction |
| `GET` | `/api/reports/...` | `overview`, `daily-activity`, `channels`, `top-accounts`, `failures`, `daily-amounts`, `busy-accounts`, `customers/{id}/history` |
| `GET` | `/api/auth/me` | The logged-in staff member |

Example (same shape as the assignment's sample transaction):

```bash
curl -X POST http://localhost:8080/api/transactions \
  -H "Content-Type: application/json" \
  -d '{"transactionId":"TXN100234","sourceAccount":"ACC000001","destinationAccount":"ACC000004","amount":12500.00,"type":"TRANSFER"}'
```

```json
{"transactionId":"TXN100234","status":"SUCCESS","errorCategory":null,"message":"Transaction completed successfully","durationMs":80.720}
```

| HTTP | Meaning |
|---|---|
| 200 | `SUCCESS` - money moved and committed |
| 409 | `REJECTED` / `DUPLICATE_TRANSACTION` - id already processed, no money moved |
| 422 | `REJECTED` - business rule (invalid amount, unknown/inactive account, insufficient balance) |
| 503 | `FAILED` - technical problem (lock conflict after retries, database error) |
| 400 | Malformed request (missing field, invalid JSON) - not stored |

## Staff console

A browser console for bank staff, served by nginx at http://localhost:3000 (React 18 + Vite + TypeScript). It talks to the same REST API; there is no simulator in the UI (load tests are backend-only).

| Login | Password | Role |
|---|---|---|
| `teller` | `Teller@123` | Teller: customers, accounts, transactions, reports |
| `supervisor` | `Super@123` | Supervisor: everything a teller can do, plus change account status and run simulations |

Modules (top bar):

- **Dashboard** - today's figures, 30-day activity, outcomes, channels, latest transactions, exceptions by reason.
- **Customers** - search, register, customer profile (accounts and recent transactions).
- **Accounts** - search, open account with optional opening deposit, account page with recent transactions, statement (opening / closing balance, running balance, print and CSV) and status history. A supervisor can set ACTIVE / INACTIVE / CLOSED with a recorded reason.
- **Transactions** - deposit, withdrawal and transfer forms with account look-up, confirmation and printable receipt; enquiry with filters; detail page with the audit trail.
- **Exceptions** - rejected and failed transactions by reason, with a filtered list.
- **Reports** - the five reports with parameters, charts and CSV export.

Authentication is Spring Security HTTP Basic with in-memory users (see `banking.security` in `application.yml`). Health checks and Swagger are public.

Development mode: `cd frontend && npm install && npm run dev` (port 5173, proxies to the backend on 8080). Tests: `npm test`.

## Workload simulation and performance

The simulator sends a generated workload through the real engine using a bounded `ExecutorService` (a fixed pool of N worker threads):

- **Same workload every time:** generated from a seed, so 1, 5, 10 and 20 workers process exactly the same 50,000 requests.
- **Realistic mix:** deposits, withdrawals, transfers, 2% duplicate ids, 1% invalid amounts, 1% unknown accounts, inactive accounts, and 10 "hot" accounts that 20% of requests use (so threads really compete for locks).
- **Reset before each run:** all transaction history is deleted; 500 simulation accounts (`ACC9000001`-`ACC9000500`, 100 customers) get ₹50,000 each again.
- **Checked after each run:** every distinct id was recorded exactly once, and total money = starting total + deposits - withdrawals.

```bash
./scripts/run-benchmark.sh                                  # 50,000 x [1, 5, 10, 20] workers, ~12 minutes
curl -X POST localhost:8080/api/simulations -H 'Content-Type: application/json'      -d '{"transactionCount":5000,"workerCounts":[1,10],"seed":7}'     # a quick custom run
```

Results and analysis: [docs/performance/README.md](docs/performance/README.md).

## Reports and query analysis

- [`db/reports/reports.sql`](db/reports/reports.sql): the five reports (top accounts by volume, failures by reason, daily amount by type, accounts with more than N transactions, customer history).
- [`db/explain/explain.sql`](db/explain/explain.sql): `EXPLAIN ANALYZE` of the reports and of the two queries every transaction runs.
- Output and observations: [docs/sql-analysis.md](docs/sql-analysis.md).

```bash
docker compose exec -T postgres psql -U banking -d banking -v customer_id=1 -f - < db/reports/reports.sql
docker compose exec -T postgres psql -U banking -d banking -f - < db/explain/explain.sql
```

## Logs

JSON, one object per line, with `transactionId`, `operation`, masked accounts, `thread_name`, `result`, `errorCategory` and `durationMs`. See real samples (success, every rejection type, a failure, simulation start and finish) in [docs/sample-logs.jsonl](docs/sample-logs.jsonl). Use the `dev` profile for plain-text logs.

How it works - transaction boundaries, locking, idempotency, status mapping - is explained in the [design note](docs/design-note.md).

## Roadmap

- [x] Project scaffold, Docker Compose, Maven wrapper
- [x] Database schema, constraints, indexes, seed data, ER diagram
- [x] Schema constraint tests (Testcontainers)
- [x] Deposit / withdrawal / transfer service with validation and custom exceptions
- [x] Pessimistic locking with deterministic lock order, idempotency, failure recording
- [x] Workload simulator (50,000+ transactions) with 1 / 5 / 10 / 20 workers
- [x] Concurrency and duplicate tests (mandatory ₹10,000 scenario x50, opposite transfers, concurrent duplicates)
- [x] Rollback-on-failure test (fault injection mid-transfer)
- [x] Structured JSON logging with MDC and account masking
- [x] Reporting SQL and EXPLAIN ANALYZE analysis
- [x] Performance results and analysis
- [x] React staff console with login and roles
- [x] Design note (transaction boundaries, locking, idempotency)
- [ ] Architecture diagram
