package com.banking.txn.repository;

import com.banking.txn.domain.AuditEvent;
import com.banking.txn.domain.AuditTrailEntry;
import com.banking.txn.domain.Channel;
import com.banking.txn.domain.ErrorCategory;
import com.banking.txn.domain.PageResult;
import com.banking.txn.domain.TransactionDetails;
import com.banking.txn.domain.TransactionFilter;
import com.banking.txn.domain.TransactionStatus;
import com.banking.txn.domain.TransactionType;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.OffsetDateTime;
import java.util.List;

/**
 * Read-only queries for the dashboard: transaction lists, account history and the
 * audit trail. Kept apart from {@link TransactionRepository}, which writes
 * transactions while money is moving.
 */
@Repository
public class TransactionQueryRepository {

    private static final String SELECT_DETAILS = """
            SELECT t.transaction_id, t.type, t.amount, t.source_account_id, t.destination_account_id,
                   t.channel, t.status, t.created_at, t.completed_at,
                   f.error_category, f.reason
            FROM transaction t
            LEFT JOIN failed_transaction f ON f.transaction_id = t.transaction_id
            """;

    // Every filter is optional: "CAST(:x AS type) IS NULL OR ..." is true when x is not given.
    private static final String FILTER = """
            WHERE (CAST(:status AS text)   IS NULL OR t.status = :status)
              AND (NOT CAST(:exceptionsOnly AS boolean) OR t.status <> 'SUCCESS')
              AND (CAST(:type AS text)     IS NULL OR t.type = :type)
              AND (CAST(:category AS text) IS NULL OR f.error_category = :category)
              AND (CAST(:account AS text)  IS NULL
                   OR t.source_account_id = :account OR t.destination_account_id = :account)
              AND (CAST(:search AS text)   IS NULL OR t.transaction_id ILIKE :search)
              AND (CAST(:fromDate AS date) IS NULL OR t.created_at >= CAST(:fromDate AS date))
              AND (CAST(:toDate AS date)   IS NULL OR t.created_at <  CAST(:toDate AS date) + 1)
            """;

    private static final RowMapper<TransactionDetails> DETAILS_MAPPER = (rs, rowNum) -> new TransactionDetails(
            rs.getString("transaction_id"),
            TransactionType.valueOf(rs.getString("type")),
            rs.getBigDecimal("amount"),
            rs.getString("source_account_id"),
            rs.getString("destination_account_id"),
            rs.getString("channel") == null ? null : Channel.valueOf(rs.getString("channel")),
            TransactionStatus.valueOf(rs.getString("status")),
            rs.getString("error_category") == null ? null : ErrorCategory.valueOf(rs.getString("error_category")),
            rs.getString("reason"),
            rs.getObject("created_at", OffsetDateTime.class),
            rs.getObject("completed_at", OffsetDateTime.class));

    private final NamedParameterJdbcTemplate jdbc;

    public TransactionQueryRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Newest first, filtered (see {@link TransactionFilter}). */
    public PageResult<TransactionDetails> findTransactions(TransactionFilter filter, int page, int size) {
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("status", filter.status() == null ? null : filter.status().name())
                .addValue("exceptionsOnly", filter.exceptionsOnly())
                .addValue("type", filter.type() == null ? null : filter.type().name())
                .addValue("category", filter.category() == null ? null : filter.category().name())
                .addValue("account", blankToNull(filter.accountId()))
                .addValue("search", blankToNull(filter.search()) == null ? null : "%" + filter.search().trim() + "%")
                .addValue("fromDate", filter.fromDate())
                .addValue("toDate", filter.toDate())
                .addValue("limit", size)
                .addValue("offset", page * size);

        List<TransactionDetails> items = jdbc.query(SELECT_DETAILS + FILTER + """
                ORDER BY t.created_at DESC, t.id DESC
                LIMIT :limit OFFSET :offset
                """, params, DETAILS_MAPPER);
        Long total = jdbc.queryForObject("""
                SELECT count(*)
                FROM transaction t
                LEFT JOIN failed_transaction f ON f.transaction_id = t.transaction_id
                """ + FILTER, params, Long.class);
        return new PageResult<>(items, page, size, total == null ? 0 : total);
    }

    /**
     * The latest transactions of one account, as source or destination.
     * Written as two indexed lookups joined with UNION ALL (see docs/sql-analysis.md, Q4).
     */
    public List<TransactionDetails> findAccountHistory(String accountId, int limit) {
        return jdbc.query("""
                WITH ids AS (
                    SELECT id FROM transaction WHERE source_account_id = :accountId
                    UNION ALL
                    SELECT id FROM transaction WHERE destination_account_id = :accountId
                )
                """ + SELECT_DETAILS + """
                WHERE t.id IN (SELECT id FROM ids)
                ORDER BY t.created_at DESC, t.id DESC
                LIMIT :limit
                """, new MapSqlParameterSource().addValue("accountId", accountId).addValue("limit", limit),
                DETAILS_MAPPER);
    }

    /** Every audit event of one transaction, oldest first. */
    public List<AuditTrailEntry> findAuditTrail(String transactionId) {
        return jdbc.query("""
                SELECT event, thread_name, attempt, duration_ms, source_balance_after,
                       destination_balance_after, details, created_at
                FROM transaction_audit
                WHERE transaction_id = :transactionId
                ORDER BY created_at, audit_id
                """, new MapSqlParameterSource("transactionId", transactionId), (rs, rowNum) -> new AuditTrailEntry(
                AuditEvent.valueOf(rs.getString("event")),
                rs.getString("thread_name"),
                rs.getInt("attempt"),
                rs.getBigDecimal("duration_ms"),
                rs.getBigDecimal("source_balance_after"),
                rs.getBigDecimal("destination_balance_after"),
                rs.getString("details"),
                rs.getObject("created_at", OffsetDateTime.class)));
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
