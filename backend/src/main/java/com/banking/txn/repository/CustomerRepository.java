package com.banking.txn.repository;

import com.banking.txn.domain.Customer;
import com.banking.txn.domain.NewCustomerRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.time.OffsetDateTime;
import java.util.Optional;

@Repository
public class CustomerRepository {

    private static final RowMapper<Customer> CUSTOMER_MAPPER = (rs, rowNum) -> new Customer(
            rs.getLong("customer_id"),
            rs.getString("full_name"),
            rs.getString("email"),
            rs.getString("phone"),
            rs.getObject("created_at", OffsetDateTime.class));

    private final JdbcTemplate jdbc;

    public CustomerRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Inserts the customer and returns it with its new id. A second customer with the
     * same email (any letter case) is refused by the unique index uq_customer_email_ci,
     * which Spring reports as DuplicateKeyException.
     */
    public Customer insert(NewCustomerRequest request) {
        return jdbc.queryForObject("""
                INSERT INTO customer (full_name, email, phone) VALUES (?, ?, ?)
                RETURNING customer_id, full_name, email, phone, created_at
                """, CUSTOMER_MAPPER,
                request.fullName().trim(), request.email().trim(), blankToNull(request.phone()));
    }

    public Optional<Customer> findById(long customerId) {
        return jdbc.query("SELECT customer_id, full_name, email, phone, created_at FROM customer WHERE customer_id = ?",
                CUSTOMER_MAPPER, customerId).stream().findFirst();
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
