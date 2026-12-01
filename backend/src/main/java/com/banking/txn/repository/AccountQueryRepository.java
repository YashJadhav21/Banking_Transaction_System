package com.banking.txn.repository;

import com.banking.txn.domain.AccountStatus;
import com.banking.txn.domain.AccountSummary;
import com.banking.txn.domain.CustomerSummary;
import com.banking.txn.domain.PageResult;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.List;

/**
 * Read-only queries for the staff console (account list, customer list).
 * Kept apart from {@link AccountRepository}, which holds the locking and balance
 * updates used while moving money.
 *
 * Optional filters use the pattern "CAST(:x AS text) IS NULL OR column = :x":
 * when the filter is not given (null) the condition is always true. The CAST tells
 * PostgreSQL the type of a null parameter.
 */
@Repository
public class AccountQueryRepository {

    private static final String FILTER = """
            FROM account a
            JOIN customer c ON c.customer_id = a.customer_id
            WHERE (CAST(:status AS text) IS NULL OR a.status = :status)
              AND (CAST(:search AS text) IS NULL
                   OR a.account_id ILIKE :search OR c.full_name ILIKE :search)
            """;

    private static final RowMapper<AccountSummary> ACCOUNT_MAPPER = (rs, rowNum) -> new AccountSummary(
            rs.getString("account_id"),
            rs.getLong("customer_id"),
            rs.getString("full_name"),
            rs.getString("account_type"),
            rs.getBigDecimal("balance"),
            AccountStatus.valueOf(rs.getString("status")));

    private final NamedParameterJdbcTemplate jdbc;

    public AccountQueryRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Accounts ordered by id. search matches part of the account id or the customer name. */
    public PageResult<AccountSummary> findAccounts(String search, AccountStatus status, int page, int size) {
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("status", status == null ? null : status.name())
                .addValue("search", search == null || search.isBlank() ? null : "%" + search.trim() + "%")
                .addValue("limit", size)
                .addValue("offset", page * size);

        List<AccountSummary> items = jdbc.query("""
                SELECT a.account_id, a.customer_id, c.full_name, a.account_type, a.balance, a.status
                """ + FILTER + """
                ORDER BY a.account_id
                LIMIT :limit OFFSET :offset
                """, params, ACCOUNT_MAPPER);
        Long total = jdbc.queryForObject("SELECT count(*) " + FILTER, params, Long.class);
        return new PageResult<>(items, page, size, total == null ? 0 : total);
    }

    /** The accounts of one customer (for the customer view). */
    public List<AccountSummary> findAccountsOfCustomer(long customerId) {
        return jdbc.query("""
                SELECT a.account_id, a.customer_id, c.full_name, a.account_type, a.balance, a.status
                FROM account a
                JOIN customer c ON c.customer_id = a.customer_id
                WHERE a.customer_id = :customerId
                ORDER BY a.account_id
                """, new MapSqlParameterSource("customerId", customerId), ACCOUNT_MAPPER);
    }

    /** Customers ordered by name. search matches part of the name, email or phone. */
    public PageResult<CustomerSummary> findCustomers(String search, int page, int size) {
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("search", search == null || search.isBlank() ? null : "%" + search.trim() + "%")
                .addValue("limit", size)
                .addValue("offset", page * size);
        String filter = """
                WHERE CAST(:search AS text) IS NULL
                   OR c.full_name ILIKE :search OR c.email ILIKE :search OR c.phone ILIKE :search
                """;

        List<CustomerSummary> items = jdbc.query("""
                SELECT c.customer_id, c.full_name, c.email, c.phone,
                       count(a.account_id)          AS account_count,
                       COALESCE(sum(a.balance), 0)  AS total_balance
                FROM customer c
                LEFT JOIN account a ON a.customer_id = c.customer_id
                """ + filter + """
                GROUP BY c.customer_id
                ORDER BY c.full_name, c.customer_id
                LIMIT :limit OFFSET :offset
                """, params, (rs, rowNum) -> new CustomerSummary(
                rs.getLong("customer_id"),
                rs.getString("full_name"),
                rs.getString("email"),
                rs.getString("phone"),
                rs.getInt("account_count"),
                rs.getBigDecimal("total_balance")));
        Long total = jdbc.queryForObject("SELECT count(*) FROM customer c " + filter, params, Long.class);
        return new PageResult<>(items, page, size, total == null ? 0 : total);
    }
}
