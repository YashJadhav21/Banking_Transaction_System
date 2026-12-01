package com.banking.txn.report;

import com.banking.txn.domain.TransactionStatus;
import com.banking.txn.domain.TransactionType;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;

/** The row types returned by the reports. One record per report. */
public final class Reports {

    private Reports() {
    }

    /** Headline numbers for the dashboard's overview page. */
    public record Overview(
            long customers,
            long accounts,
            long activeAccounts,
            BigDecimal totalBalance,
            long transactions,
            long succeeded,
            long rejected,
            long failed,
            BigDecimal amountMoved,
            long transactionsToday,
            BigDecimal amountToday,
            long exceptionsToday) {
    }

    /** Dashboard: activity on one calendar day (days without transactions are included as zeros). */
    public record DayActivity(
            LocalDate day,
            long transactions,
            long succeeded,
            long notSucceeded,
            BigDecimal amount) {
    }

    /** Dashboard: transactions per channel (ATM, Internet, Mobile, Branch). */
    public record ChannelActivity(
            String channel,
            long transactions,
            BigDecimal amount) {
    }

    /** Report 1: top accounts by transaction volume. */
    public record TopAccount(
            String accountId,
            String customerName,
            long transactionCount,
            BigDecimal totalVolume) {
    }

    /** Report 2: failed transactions grouped by reason. */
    public record FailureGroup(
            TransactionStatus status,
            String errorCategory,
            long transactions,
            BigDecimal pctOfAllFailures,
            BigDecimal attemptedAmount,
            OffsetDateTime firstSeen,
            OffsetDateTime lastSeen) {
    }

    /** Report 3: daily transaction amount by type. */
    public record DailyAmount(
            LocalDate day,
            TransactionType type,
            long transactions,
            BigDecimal totalAmount) {
    }

    /** Report 4: accounts with more than N transactions. */
    public record BusyAccount(
            String accountId,
            long transactionCount,
            long succeeded) {
    }

    /** Report 5: one line of a customer's transaction history. */
    public record HistoryLine(
            OffsetDateTime createdAt,
            String transactionId,
            TransactionType type,
            String accountId,
            String direction,
            BigDecimal amount,
            TransactionStatus status,
            String failureReason) {
    }
}
