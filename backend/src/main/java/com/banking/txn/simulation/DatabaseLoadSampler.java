package com.banking.txn.simulation;

import com.banking.txn.simulation.SimulationRepository.DbActivity;
import com.zaxxer.hikari.HikariPoolMXBean;

import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Looks at the database every 100 ms during a run, to show where the time goes:
 * <ul>
 *   <li>busy sessions: how many connections are really doing work in the database</li>
 *   <li>waiting for a row lock: threads queued behind each other on the same account</li>
 *   <li>waiting for the WAL flush: COMMITs waiting for the disk</li>
 *   <li>threads waiting for a connection: the connection pool is too small</li>
 * </ul>
 * We keep sums (for averages) and maximums. The counters are atomic because the
 * sampling thread writes them and the simulator thread reads them.
 */
class DatabaseLoadSampler {

    private final SimulationRepository repository;
    private final HikariPoolMXBean pool;
    private final ScheduledExecutorService scheduler = Executors.newSingleThreadScheduledExecutor(
            Thread.ofPlatform().name("sim-sampler").daemon(true).factory());

    private final AtomicLong samples = new AtomicLong();
    private final AtomicLong busyTotal = new AtomicLong();
    private final AtomicLong lockWaitTotal = new AtomicLong();
    private final AtomicLong walWaitTotal = new AtomicLong();
    private final AtomicInteger lockWaitMax = new AtomicInteger();
    private final AtomicInteger connectionWaitMax = new AtomicInteger();

    DatabaseLoadSampler(SimulationRepository repository, HikariPoolMXBean pool) {
        this.repository = repository;
        this.pool = pool;
    }

    void start() {
        scheduler.scheduleAtFixedRate(this::sample, 0, 100, TimeUnit.MILLISECONDS);
    }

    void stop() throws InterruptedException {
        scheduler.shutdown();
        scheduler.awaitTermination(5, TimeUnit.SECONDS);
    }

    private void sample() {
        try {
            DbActivity now = repository.currentActivity();
            samples.incrementAndGet();
            busyTotal.addAndGet(now.busy());
            lockWaitTotal.addAndGet(now.waitingForLock());
            walWaitTotal.addAndGet(now.waitingForWalFlush());
            lockWaitMax.accumulateAndGet(now.waitingForLock(), Math::max);
            connectionWaitMax.accumulateAndGet(pool.getThreadsAwaitingConnection(), Math::max);
        } catch (RuntimeException e) {
            // Swallowed on purpose: an exception here would cancel all later samples.
        }
    }

    double averageBusySessions() {
        return averageOf(busyTotal);
    }

    double averageSessionsWaitingForLock() {
        return averageOf(lockWaitTotal);
    }

    double averageSessionsWaitingForWalFlush() {
        return averageOf(walWaitTotal);
    }

    int maxSessionsWaitingForLock() {
        return lockWaitMax.get();
    }

    int maxThreadsWaitingForConnection() {
        return connectionWaitMax.get();
    }

    private double averageOf(AtomicLong total) {
        long count = samples.get();
        return count == 0 ? 0 : (double) total.get() / count;
    }
}
