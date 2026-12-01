package com.banking.txn.repository;

import com.banking.txn.domain.Channel;
import com.banking.txn.domain.TransactionType;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;

/**
 * SQL for account statements. Only SUCCESS transactions are entries: rejected and
 * failed ones never changed the balance. Must be called inside one read-only
 * transaction (see StatementService) so both queries see the same data.
 */
@Repository
public class StatementRepository {

    /** One statement entry as read from the database, before the description is added. */
    public record Entry(OffsetDateTime postedAt, String transactionId, TransactionType type, Channel channel,
                        BigDecimal debit, BigDecimal credit, String counterparty, BigDecimal balance) {
    }

    private final NamedParameterJdbcTemplate jdbc;

    public StatementRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * The balance at the start of fromDate: today's balance with every later
     * movement undone (credits taken back out, debits put back in).
     */
    public BigDecimal openingBalance(String accountId, LocalDate fromDate) {
        return jdbc.queryForObject("""
                SELECT a.balance
                       - COALESCE((SELECT sum(amount) FROM transaction
                                   WHERE status = 'SUCCESS' AND destination_account_id = :account
                                     AND created_at >= :from), 0)
                       + COALESCE((SELECT sum(amount) FROM transaction
                                   WHERE status = 'SUCCESS' AND source_account_id = :account
                                     AND created_at >= :from), 0)
                FROM account a
                WHERE a.account_id = :account
                """, new MapSqlParameterSource().addValue("account", accountId).addValue("from", fromDate),
                BigDecimal.class);
    }

    /**
     * Entries from fromDate up to and including toDate, oldest first, with the
     * running balance after each one (a window function over the ordered entries).
     *
     * Ordered by completed_at, which is set after the account rows are locked, so it
     * follows the order in which the transactions really changed the balance.
     * The two halves use the two partial indexes on source / destination account.
     */
    public List<Entry> entries(String accountId, LocalDate fromDate, LocalDate toDate, BigDecimal openingBalance) {
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("account", accountId)
                .addValue("from", fromDate)
                .addValue("toExclusive", toDate.plusDays(1))
                .addValue("opening", openingBalance);
        return jdbc.query("""
                WITH entries AS (
                    SELECT t.id, t.completed_at, t.transaction_id, t.type, t.channel,
                           t.amount AS debit, CAST(NULL AS numeric) AS credit,
                           t.destination_account_id AS counterparty
                    FROM transaction t
                    WHERE t.source_account_id = :account AND t.status = 'SUCCESS'
                      AND t.created_at >= :from AND t.created_at < :toExclusive
                    UNION ALL
                    SELECT t.id, t.completed_at, t.transaction_id, t.type, t.channel,
                           NULL, t.amount,
                           t.source_account_id
                    FROM transaction t
                    WHERE t.destination_account_id = :account AND t.status = 'SUCCESS'
                      AND t.created_at >= :from AND t.created_at < :toExclusive
                )
                SELECT e.*,
                       CAST(:opening AS numeric)
                         + sum(COALESCE(e.credit, 0) - COALESCE(e.debit, 0)) OVER (ORDER BY e.completed_at, e.id)
                         AS balance
                FROM entries e
                ORDER BY e.completed_at, e.id
                """, params, (rs, rowNum) -> new Entry(
                rs.getObject("completed_at", OffsetDateTime.class),
                rs.getString("transaction_id"),
                TransactionType.valueOf(rs.getString("type")),
                rs.getString("channel") == null ? null : Channel.valueOf(rs.getString("channel")),
                rs.getBigDecimal("debit"),
                rs.getBigDecimal("credit"),
                rs.getString("counterparty"),
                rs.getBigDecimal("balance")));
    }
}
