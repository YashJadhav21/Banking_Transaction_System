package com.banking.txn.simulation;

import com.banking.txn.domain.ErrorCategory;

import java.util.Map;

/** Measurements for one run (one worker count). Times are in milliseconds unless the name says otherwise. */
public record SimulationResult(
        int workers,
        int transactions,
        long seed,

        // Speed
        double elapsedSeconds,
        double throughputTps,

        // Outcomes
        long succeeded,
        long rejected,
        long failed,
        Map<ErrorCategory, Long> notSucceededByCategory,

        // Time to process one transaction inside the engine (excludes time queued for a free worker)
        double avgLatencyMs,
        double p50LatencyMs,
        double p95LatencyMs,
        double p99LatencyMs,
        double maxLatencyMs,

        // Where the time goes (bottleneck indicators)
        long retriedTransactions,
        long deadlocks,
        double avgBusyDbSessions,
        double avgSessionsWaitingForLock,
        double avgSessionsWaitingForWalFlush,
        int maxSessionsWaitingForLock,
        int maxThreadsWaitingForConnection,

        // Integrity checks: both must be true for every run
        boolean everyRequestRecorded,
        boolean moneyConserved) {
}
