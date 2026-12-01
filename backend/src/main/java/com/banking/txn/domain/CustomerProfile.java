package com.banking.txn.domain;

import java.math.BigDecimal;
import java.util.List;

/** "Customer 360": the customer, all their accounts, and totals across them. */
public record CustomerProfile(
        Customer customer,
        List<AccountSummary> accounts,
        int activeAccounts,
        BigDecimal totalBalance) {
}
