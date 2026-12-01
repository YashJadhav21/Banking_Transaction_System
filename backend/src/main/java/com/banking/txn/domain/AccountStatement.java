package com.banking.txn.domain;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * Account statement for a date range (both days inclusive). Only successful
 * transactions are posted entries; rejected ones never touched the balance.
 * closingBalance = openingBalance + totalCredits - totalDebits.
 */
public record AccountStatement(
        String accountId,
        String customerName,
        String accountType,
        AccountStatus status,
        LocalDate fromDate,
        LocalDate toDate,
        BigDecimal openingBalance,
        BigDecimal totalCredits,
        BigDecimal totalDebits,
        BigDecimal closingBalance,
        List<StatementLine> lines) {
}
