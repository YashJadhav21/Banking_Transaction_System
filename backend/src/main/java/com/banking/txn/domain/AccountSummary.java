package com.banking.txn.domain;

import java.math.BigDecimal;

/** One row of the account list: the account plus its owner's name. */
public record AccountSummary(
        String accountId,
        long customerId,
        String customerName,
        String accountType,
        BigDecimal balance,
        AccountStatus status) {
}
