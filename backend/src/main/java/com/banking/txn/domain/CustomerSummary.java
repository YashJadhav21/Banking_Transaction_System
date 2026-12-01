package com.banking.txn.domain;

import java.math.BigDecimal;

/** One row of the customer list. */
public record CustomerSummary(
        long customerId,
        String fullName,
        String email,
        String phone,
        int accountCount,
        BigDecimal totalBalance) {
}
