package com.banking.txn.report;

import com.banking.txn.domain.TransactionStatus;
import com.banking.txn.domain.TransactionType;
import com.banking.txn.report.Reports.BusyAccount;
import com.banking.txn.report.Reports.ChannelActivity;
import com.banking.txn.report.Reports.DayActivity;
import com.banking.txn.report.Reports.DailyAmount;
import com.banking.txn.report.Reports.FailureGroup;
import com.banking.txn.report.Reports.HistoryLine;
import com.banking.txn.report.Reports.Overview;
import com.banking.txn.report.Reports.TopAccount;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;

/**
 * The five reports from the assignment, served to the dashboard.
 * The SQL is the same as in db/reports/reports.sql, where each query is explained;
 * its plans are analysed in docs/sql-analysis.md.
 */
@Repository
public class ReportRepository {

    private final NamedParameterJdbcTemplate jdbc;

    public ReportRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Overview overview() {
        return jdbc.getJdbcTemplate().queryForObject("""
                SELECT (SELECT count(*) FROM customer)                          AS customers,
                       (SELECT count(*) FROM account)                           AS accounts,
                       (SELECT count(*) FROM account WHERE status = 'ACTIVE')   AS active_accounts,
                       (SELECT COALESCE(sum(balance), 0) FROM account)          AS total_balance,
                       count(*)                                                 AS transactions,
                       count(*) FILTER (WHERE status = 'SUCCESS')               AS succeeded,
                       count(*) FILTER (WHERE status = 'REJECTED')              AS rejected,
                       count(*) FILTER (WHERE status = 'FAILED')                AS failed,
                       COALESCE(sum(amount) FILTER (WHERE status = 'SUCCESS'), 0) AS amount_moved,
                       count(*) FILTER (WHERE created_at >= current_date)       AS transactions_today,
                       COALESCE(sum(amount) FILTER (WHERE status = 'SUCCESS' AND created_at >= current_date), 0)
                                                                                AS amount_today,
                       count(*) FILTER (WHERE status <> 'SUCCESS' AND created_at >= current_date)
                                                                                AS exceptions_today
                FROM transaction
                """, (rs, rowNum) -> new Overview(
                rs.getLong("customers"),
                rs.getLong("accounts"),
                rs.getLong("active_accounts"),
                rs.getBigDecimal("total_balance"),
                rs.getLong("transactions"),
                rs.getLong("succeeded"),
                rs.getLong("rejected"),
                rs.getLong("failed"),
                rs.getBigDecimal("amount_moved"),
                rs.getLong("transactions_today"),
                rs.getBigDecimal("amount_today"),
                rs.getLong("exceptions_today")));
    }

    /**
     * Activity for each of the last `days` days, including today. generate_series
     * produces every day, and the LEFT JOIN keeps days with no transactions (as zeros),
     * so the dashboard chart has no gaps. Uses idx_transaction_created_type.
     */
    public List<DayActivity> dailyActivity(int days) {
        return jdbc.query("""
                SELECT CAST(d.day AS date)                                     AS day,
                       count(t.id)                                             AS transactions,
                       count(t.id) FILTER (WHERE t.status = 'SUCCESS')         AS succeeded,
                       count(t.id) FILTER (WHERE t.status <> 'SUCCESS')        AS not_succeeded,
                       COALESCE(sum(t.amount) FILTER (WHERE t.status = 'SUCCESS'), 0) AS amount
                FROM generate_series(current_date - (:days - 1), current_date, INTERVAL '1 day') AS d(day)
                LEFT JOIN transaction t
                       ON t.created_at >= d.day AND t.created_at < d.day + INTERVAL '1 day'
                GROUP BY d.day
                ORDER BY d.day
                """, new MapSqlParameterSource("days", days), (rs, rowNum) -> new DayActivity(
                rs.getObject("day", LocalDate.class),
                rs.getLong("transactions"),
                rs.getLong("succeeded"),
                rs.getLong("not_succeeded"),
                rs.getBigDecimal("amount")));
    }

    /** Transactions per channel over the last `days` days. Requests without a channel count as UNSPECIFIED. */
    public List<ChannelActivity> channelActivity(int days) {
        return jdbc.query("""
                SELECT COALESCE(channel, 'UNSPECIFIED')                                AS channel,
                       count(*)                                                       AS transactions,
                       COALESCE(sum(amount) FILTER (WHERE status = 'SUCCESS'), 0)     AS amount
                FROM transaction
                WHERE created_at >= current_date - (:days - 1)
                GROUP BY 1
                ORDER BY transactions DESC
                """, new MapSqlParameterSource("days", days), (rs, rowNum) -> new ChannelActivity(
                rs.getString("channel"),
                rs.getLong("transactions"),
                rs.getBigDecimal("amount")));
    }

    /** Report 1. Aggregate per account first, then join only the top rows (see sql-analysis.md, Q5). */
    public List<TopAccount> topAccountsByVolume(int limit) {
        return jdbc.query("""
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
                    LIMIT :limit
                )
                SELECT t.account_id, c.full_name, t.transaction_count, t.total_volume
                FROM top_accounts t
                JOIN account  a ON a.account_id  = t.account_id
                JOIN customer c ON c.customer_id = a.customer_id
                ORDER BY t.total_volume DESC
                """, new MapSqlParameterSource("limit", limit), (rs, rowNum) -> new TopAccount(
                rs.getString("account_id"),
                rs.getString("full_name"),
                rs.getLong("transaction_count"),
                rs.getBigDecimal("total_volume")));
    }

    /** Report 2. */
    public List<FailureGroup> failuresByReason() {
        return jdbc.query("""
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
                ORDER BY transactions DESC
                """, new MapSqlParameterSource(), (rs, rowNum) -> new FailureGroup(
                TransactionStatus.valueOf(rs.getString("status")),
                rs.getString("error_category"),
                rs.getLong("transactions"),
                rs.getBigDecimal("pct_of_all_failures"),
                rs.getBigDecimal("attempted_amount"),
                rs.getObject("first_seen", OffsetDateTime.class),
                rs.getObject("last_seen", OffsetDateTime.class)));
    }

    /** Report 3. from is inclusive, to is exclusive. */
    public List<DailyAmount> dailyAmountByType(LocalDate from, LocalDate to) {
        return jdbc.query("""
                SELECT created_at::date AS day, type, count(*) AS transactions, sum(amount) AS total_amount
                FROM transaction
                WHERE status = 'SUCCESS'
                  AND created_at >= :from
                  AND created_at <  :to
                GROUP BY day, type
                ORDER BY day, type
                """, new MapSqlParameterSource().addValue("from", from).addValue("to", to),
                (rs, rowNum) -> new DailyAmount(
                        rs.getObject("day", LocalDate.class),
                        TransactionType.valueOf(rs.getString("type")),
                        rs.getLong("transactions"),
                        rs.getBigDecimal("total_amount")));
    }

    /** Report 4. */
    public List<BusyAccount> accountsWithMoreThan(int minTransactions) {
        return jdbc.query("""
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
                HAVING count(*) > :minTransactions
                ORDER BY transaction_count DESC
                """, new MapSqlParameterSource("minTransactions", minTransactions), (rs, rowNum) -> new BusyAccount(
                rs.getString("account_id"),
                rs.getLong("transaction_count"),
                rs.getLong("succeeded")));
    }

    /** Report 5. Newest first. */
    public List<HistoryLine> customerHistory(long customerId, int limit) {
        return jdbc.query("""
                WITH customer_accounts AS (
                    SELECT account_id FROM account WHERE customer_id = :customerId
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
                SELECT h.created_at, h.transaction_id, h.type, h.account_id, h.direction,
                       h.amount, h.status, f.reason AS failure_reason
                FROM history h
                LEFT JOIN failed_transaction f ON f.transaction_id = h.transaction_id
                ORDER BY h.created_at DESC, h.id DESC
                LIMIT :limit
                """, new MapSqlParameterSource().addValue("customerId", customerId).addValue("limit", limit),
                (rs, rowNum) -> new HistoryLine(
                        rs.getObject("created_at", OffsetDateTime.class),
                        rs.getString("transaction_id"),
                        TransactionType.valueOf(rs.getString("type")),
                        rs.getString("account_id"),
                        rs.getString("direction"),
                        rs.getBigDecimal("amount"),
                        TransactionStatus.valueOf(rs.getString("status")),
                        rs.getString("failure_reason")));
    }
}
