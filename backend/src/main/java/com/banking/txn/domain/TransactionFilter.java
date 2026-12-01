package com.banking.txn.domain;

import java.time.LocalDate;

/**
 * Optional filters for the transaction list. A null value means "no filter".
 * exceptionsOnly = only REJECTED and FAILED transactions (the exceptions desk).
 * fromDate / toDate are inclusive calendar days.
 */
public record TransactionFilter(
        TransactionStatus status,
        TransactionType type,
        ErrorCategory category,
        String accountId,
        String search,
        LocalDate fromDate,
        LocalDate toDate,
        boolean exceptionsOnly) {
}
