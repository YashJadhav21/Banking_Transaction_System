package com.banking.txn.domain;

import java.time.OffsetDateTime;

/** One row of an account's status history. */
public record StatusChange(
        AccountStatus oldStatus,
        AccountStatus newStatus,
        String reason,
        String changedBy,
        OffsetDateTime changedAt) {
}
