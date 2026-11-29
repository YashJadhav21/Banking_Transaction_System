package com.banking.txn.simulation;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;

/**
 * SQL used only by the simulator: resetting the data before a run and reading
 * numbers for the results.
 */
@Repository
public class SimulationRepository {

    /** Each simulation customer owns this many accounts (like the demo seed). */
    static final int ACCOUNTS_PER_CUSTOMER = 5;

    private final JdbcTemplate jdbc;

    public SimulationRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Simulation accounts are ACC9000001, ACC9000002, ... so they never clash with the demo seed. */
    static String accountId(int number) {
        return "ACC9%06d".formatted(number);
    }

    /**
     * Puts the database back to the same starting point before every run, so the
     * runs with 1, 5, 10 and 20 workers are comparable:
     * all transaction history is removed and every simulation account gets the
     * same starting balance again. Every 50th account is INACTIVE.
     * Accounts 1-5 belong to simulation customer 1, accounts 6-10 to customer 2, and so on.
     */
    @Transactional
    public void reset(int accountCount, BigDecimal startingBalance) {
        jdbc.execute("TRUNCATE transaction_audit, failed_transaction, transaction RESTART IDENTITY");

        int customerCount = (accountCount + ACCOUNTS_PER_CUSTOMER - 1) / ACCOUNTS_PER_CUSTOMER;
        jdbc.update("""
                INSERT INTO customer (full_name, email)
                SELECT 'Simulation Customer ' || c, 'sim.customer' || c || '@example.com'
                FROM generate_series(1, ?) AS c
                ON CONFLICT ((lower(email))) DO NOTHING""", customerCount);

        // Must produce the same ids as accountId(): 'ACC9' + 6 digits.
        jdbc.update("""
                INSERT INTO account (account_id, customer_id, balance, status)
                SELECT 'ACC9' || lpad(n::text, 6, '0'), cu.customer_id, ?,
                       CASE WHEN n % 50 = 0 THEN 'INACTIVE' ELSE 'ACTIVE' END
                FROM generate_series(1, ?) AS n
                JOIN customer cu
                  ON lower(cu.email) = 'sim.customer' || ((n - 1) / ? + 1) || '@example.com'
                ON CONFLICT (account_id) DO UPDATE
                    SET customer_id = EXCLUDED.customer_id, balance = EXCLUDED.balance,
                        status = EXCLUDED.status, updated_at = now()""",
                startingBalance, accountCount, ACCOUNTS_PER_CUSTOMER);
    }

    public BigDecimal totalBalance() {
        return jdbc.queryForObject("SELECT COALESCE(SUM(balance), 0) FROM account", BigDecimal.class);
    }

    /** Money that came in (deposits) minus money that went out (withdrawals). Transfers only move it around. */
    public BigDecimal netDeposited() {
        return jdbc.queryForObject("""
                SELECT COALESCE(SUM(CASE type WHEN 'DEPOSIT' THEN amount
                                              WHEN 'WITHDRAWAL' THEN -amount
                                              ELSE 0 END), 0)
                FROM transaction WHERE status = 'SUCCESS'""", BigDecimal.class);
    }

    public long transactionRows() {
        return jdbc.queryForObject("SELECT count(*) FROM transaction", Long.class);
    }

    /** Transactions that only finished after at least one lock-conflict retry. */
    public long retriedTransactions() {
        return jdbc.queryForObject("SELECT count(*) FROM transaction_audit WHERE attempt > 1", Long.class);
    }

    /** PostgreSQL's own count of deadlocks it detected in this database (since the server started). */
    public long deadlocks() {
        return jdbc.queryForObject(
                "SELECT deadlocks FROM pg_stat_database WHERE datname = current_database()", Long.class);
    }

    /**
     * A snapshot of what the application's database sessions are doing right now
     * (the sampler's own session is left out):
     * busy = running a statement, lock = waiting for another transaction's row lock,
     * walFlush = waiting for the write-ahead log to reach the disk, which is what makes a COMMIT durable.
     */
    public DbActivity currentActivity() {
        return jdbc.queryForObject("""
                SELECT count(*) FILTER (WHERE state = 'active')                   AS busy,
                       count(*) FILTER (WHERE wait_event_type = 'Lock')            AS lock_wait,
                       count(*) FILTER (WHERE wait_event IN ('WALSync', 'WALWrite')) AS wal_wait
                FROM pg_stat_activity
                WHERE datname = current_database() AND pid <> pg_backend_pid()""",
                (rs, rowNum) -> new DbActivity(rs.getInt("busy"), rs.getInt("lock_wait"), rs.getInt("wal_wait")));
    }

    public record DbActivity(int busy, int waitingForLock, int waitingForWalFlush) {
    }
}
