package com.banking.txn.simulation;

import com.banking.txn.domain.ErrorCategory;
import com.banking.txn.domain.TransactionRequest;
import com.banking.txn.domain.TransactionResult;
import com.banking.txn.domain.TransactionStatus;
import com.banking.txn.service.TransactionService;
import com.zaxxer.hikari.HikariDataSource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import javax.sql.DataSource;
import java.math.BigDecimal;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicBoolean;

import static net.logstash.logback.argument.StructuredArguments.kv;

/**
 * Runs the same generated workload through the real {@link TransactionService},
 * once per worker count, and measures each run.
 *
 * Each run:
 * <ol>
 *   <li>resets the data (same accounts, same starting balances, no history)</li>
 *   <li>generates the workload from the seed (identical for every worker count)</li>
 *   <li>submits every request to a fixed-size thread pool of N workers</li>
 *   <li>waits for all of them, then collects the numbers and checks integrity</li>
 * </ol>
 */
@Service
public class SimulationService {

    private static final Logger log = LoggerFactory.getLogger(SimulationService.class);

    static final int ACCOUNT_COUNT = 500;
    static final BigDecimal STARTING_BALANCE = new BigDecimal("50000.00");

    private final TransactionService transactionService;
    private final SimulationRepository repository;
    private final HikariDataSource dataSource;

    /** Guards against two simulations running at once (they would reset each other's data). */
    private final AtomicBoolean running = new AtomicBoolean(false);

    /** Results of the last benchmark, for GET /api/simulations/latest. */
    private volatile List<SimulationResult> latestResults = List.of();

    public SimulationService(TransactionService transactionService, SimulationRepository repository,
                             DataSource dataSource) throws SQLException {
        this.transactionService = transactionService;
        this.repository = repository;
        this.dataSource = dataSource.unwrap(HikariDataSource.class);
    }

    public List<SimulationResult> runBenchmark(SimulationRequest request) {
        if (!running.compareAndSet(false, true)) {
            throw new SimulationAlreadyRunningException();
        }
        try {
            List<SimulationResult> results = new ArrayList<>();
            for (int workers : request.workerCounts()) {
                results.add(runOnce(request.transactionCount(), workers, request.seed()));
            }
            latestResults = List.copyOf(results);
            return results;
        } finally {
            running.set(false);
        }
    }

    public List<SimulationResult> latestResults() {
        return latestResults;
    }

    SimulationResult runOnce(int transactionCount, int workers, long seed) {
        log.info("Simulation starting {} {} {}",
                kv("workers", workers), kv("transactions", transactionCount), kv("seed", seed));

        repository.reset(ACCOUNT_COUNT, STARTING_BALANCE);
        List<TransactionRequest> workload = WorkloadGenerator.generate(transactionCount, ACCOUNT_COUNT, seed);
        BigDecimal totalBefore = repository.totalBalance();
        long deadlocksBefore = repository.deadlocks();

        // One task per request. Each task just calls the normal engine, like an HTTP request would.
        List<Callable<TransactionResult>> tasks = new ArrayList<>(workload.size());
        for (TransactionRequest request : workload) {
            tasks.add(() -> transactionService.process(request));
        }

        // Bounded pool: exactly `workers` threads. Extra tasks wait in the pool's queue.
        ExecutorService pool = Executors.newFixedThreadPool(workers,
                Thread.ofPlatform().name("sim-worker-", 1).factory());
        DatabaseLoadSampler sampler = new DatabaseLoadSampler(repository, dataSource.getHikariPoolMXBean());

        List<Future<TransactionResult>> futures;
        long startNanos = System.nanoTime();
        sampler.start();
        try {
            futures = pool.invokeAll(tasks);   // blocks until every task has finished
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Simulation was interrupted", e);
        } finally {
            pool.shutdown();
        }
        long elapsedNanos = System.nanoTime() - startNanos;
        stopQuietly(sampler);

        List<TransactionResult> results = collect(futures);
        SimulationResult result = summarize(workers, seed, results, elapsedNanos, sampler,
                totalBefore, deadlocksBefore, uniqueIds(workload));

        log.info("Simulation finished {} {} {} {}", kv("workers", workers),
                kv("elapsedSeconds", result.elapsedSeconds()), kv("throughputTps", result.throughputTps()),
                kv("moneyConserved", result.moneyConserved()));
        return result;
    }

    private SimulationResult summarize(int workers, long seed, List<TransactionResult> results, long elapsedNanos,
                                       DatabaseLoadSampler sampler, BigDecimal totalBefore, long deadlocksBefore,
                                       long uniqueIds) {
        long succeeded = 0;
        long rejected = 0;
        long failed = 0;
        Map<ErrorCategory, Long> byCategory = new EnumMap<>(ErrorCategory.class);
        double[] latencies = new double[results.size()];

        for (int i = 0; i < results.size(); i++) {
            TransactionResult r = results.get(i);
            latencies[i] = r.durationMs().doubleValue();
            if (r.status() == TransactionStatus.SUCCESS) {
                succeeded++;
            } else {
                if (r.status() == TransactionStatus.REJECTED) {
                    rejected++;
                } else {
                    failed++;
                }
                byCategory.merge(r.errorCategory(), 1L, Long::sum);
            }
        }

        double elapsedSeconds = elapsedNanos / 1_000_000_000.0;

        // Integrity 1: every distinct id produced exactly one transaction row (duplicates did not add rows).
        boolean everyRequestRecorded = repository.transactionRows() == uniqueIds;
        // Integrity 2: money is neither created nor lost. Final total = starting total + deposits - withdrawals.
        BigDecimal expectedTotal = totalBefore.add(repository.netDeposited());
        boolean moneyConserved = repository.totalBalance().compareTo(expectedTotal) == 0;

        Arrays.sort(latencies);
        return new SimulationResult(
                workers, results.size(), seed,
                round(elapsedSeconds), round(results.size() / elapsedSeconds),
                succeeded, rejected, failed, byCategory,
                round(average(latencies)), percentile(latencies, 50), percentile(latencies, 95),
                percentile(latencies, 99), latencies.length == 0 ? 0 : round(latencies[latencies.length - 1]),
                repository.retriedTransactions(), repository.deadlocks() - deadlocksBefore,
                round(sampler.averageBusySessions()), round(sampler.averageSessionsWaitingForLock()),
                round(sampler.averageSessionsWaitingForWalFlush()), sampler.maxSessionsWaitingForLock(),
                sampler.maxThreadsWaitingForConnection(),
                everyRequestRecorded, moneyConserved);
    }

    private static List<TransactionResult> collect(List<Future<TransactionResult>> futures) {
        List<TransactionResult> results = new ArrayList<>(futures.size());
        for (Future<TransactionResult> future : futures) {
            try {
                results.add(future.get());   // already finished, so this does not wait
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException("Simulation was interrupted", e);
            } catch (ExecutionException e) {
                // process() catches every RuntimeException itself, so this means a real bug (e.g. an Error).
                throw new IllegalStateException("A simulated transaction crashed", e.getCause());
            }
        }
        return results;
    }

    private static long uniqueIds(List<TransactionRequest> workload) {
        return workload.stream().map(TransactionRequest::transactionId).distinct().count();
    }

    private static void stopQuietly(DatabaseLoadSampler sampler) {
        try {
            sampler.stop();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private static double average(double[] values) {
        double sum = 0;
        for (double v : values) {
            sum += v;
        }
        return values.length == 0 ? 0 : sum / values.length;
    }

    /** Nearest-rank percentile on a sorted array: the value below which p% of the samples fall. */
    private static double percentile(double[] sorted, int p) {
        if (sorted.length == 0) {
            return 0;
        }
        int index = (int) Math.ceil(p / 100.0 * sorted.length) - 1;
        return round(sorted[Math.max(index, 0)]);
    }

    private static double round(double value) {
        return Math.round(value * 100) / 100.0;
    }
}
