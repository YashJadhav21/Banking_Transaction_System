package com.banking.txn.domain;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

/** One posted entry on an account statement. Exactly one of debit / credit is set. */
public record StatementLine(
        OffsetDateTime postedAt,
        String transactionId,
        TransactionType type,
        String description,
        Channel channel,
        BigDecimal debit,
        BigDecimal credit,
        BigDecimal balance) {
}
