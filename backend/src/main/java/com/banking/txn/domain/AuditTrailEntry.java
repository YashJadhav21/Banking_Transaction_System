package com.banking.txn.domain;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

/** One row of a transaction's audit trail, as shown to bank staff. */
public record AuditTrailEntry(
        AuditEvent event,
        String threadName,
        int attempt,
        BigDecimal durationMs,
        BigDecimal sourceBalanceAfter,
        BigDecimal destinationBalanceAfter,
        String details,
        OffsetDateTime createdAt) {
}
