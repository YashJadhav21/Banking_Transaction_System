package com.banking.txn.repository;

import com.banking.txn.domain.AccountStatus;
import com.banking.txn.domain.StatusChange;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.OffsetDateTime;
import java.util.List;

@Repository
public class AccountStatusHistoryRepository {

    private final JdbcTemplate jdbc;

    public AccountStatusHistoryRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public void insert(String accountId, AccountStatus oldStatus, AccountStatus newStatus, String reason,
                       String changedBy) {
        jdbc.update("""
                INSERT INTO account_status_history (account_id, old_status, new_status, reason, changed_by)
                VALUES (?, ?, ?, ?, ?)
                """, accountId, oldStatus.name(), newStatus.name(), reason, changedBy);
    }

    /** Newest change first. */
    public List<StatusChange> findByAccount(String accountId) {
        return jdbc.query("""
                SELECT old_status, new_status, reason, changed_by, changed_at
                FROM account_status_history
                WHERE account_id = ?
                ORDER BY changed_at DESC, history_id DESC
                """, (rs, rowNum) -> new StatusChange(
                AccountStatus.valueOf(rs.getString("old_status")),
                AccountStatus.valueOf(rs.getString("new_status")),
                rs.getString("reason"),
                rs.getString("changed_by"),
                rs.getObject("changed_at", OffsetDateTime.class)), accountId);
    }
}
