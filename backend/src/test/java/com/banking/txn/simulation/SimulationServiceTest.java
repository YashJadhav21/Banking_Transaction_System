package com.banking.txn.simulation;

import com.banking.txn.IntegrationTest;
import com.banking.txn.domain.ErrorCategory;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** Runs a small simulation end to end against the real database. */
class SimulationServiceTest extends IntegrationTest {

    @Autowired
    private SimulationService simulationService;

    @Test
    void smallSimulationKeepsTheDataCorrectWithOneAndManyWorkers() {
        List<SimulationResult> results = simulationService.runBenchmark(
                new SimulationRequest(3_000, List.of(1, 8), 42L));

        assertThat(results).hasSize(2);
        for (SimulationResult run : results) {
            assertThat(run.transactions()).isEqualTo(3_000);
            assertThat(run.succeeded() + run.rejected() + run.failed()).isEqualTo(3_000);
            assertThat(run.failed()).isZero();
            assertThat(run.everyRequestRecorded()).isTrue();
            assertThat(run.moneyConserved()).isTrue();
            assertThat(run.throughputTps()).isPositive();
            // Every kind of rejection the workload is designed to produce shows up.
            assertThat(run.notSucceededByCategory()).containsKeys(
                    ErrorCategory.DUPLICATE_TRANSACTION, ErrorCategory.INVALID_TRANSACTION,
                    ErrorCategory.ACCOUNT_NOT_FOUND, ErrorCategory.ACCOUNT_INACTIVE);
        }
        // Duplicates are decided by the workload, not by timing, so both runs see the same number.
        assertThat(results.get(0).notSucceededByCategory().get(ErrorCategory.DUPLICATE_TRANSACTION))
                .isEqualTo(results.get(1).notSucceededByCategory().get(ErrorCategory.DUPLICATE_TRANSACTION));
        assertThat(count("SELECT count(*) FROM account WHERE balance < 0")).isZero();
        assertThat(simulationService.latestResults()).isEqualTo(results);
    }

    @Test
    void resetRestoresStartingBalances() {
        simulationService.runBenchmark(new SimulationRequest(500, List.of(4), 1L));

        simulationService.runOnce(0, 1, 1L);

        assertThat(count("SELECT count(*) FROM transaction")).isZero();
        assertThat(count("SELECT count(*) FROM account WHERE account_id LIKE 'ACC9%'"))
                .isEqualTo(SimulationService.ACCOUNT_COUNT);
        assertThat(count("SELECT count(*) FROM account WHERE account_id LIKE 'ACC9%' AND balance <> ?",
                SimulationService.STARTING_BALANCE)).isZero();
        assertThat(count("SELECT count(*) FROM account WHERE status = 'INACTIVE'"))
                .isEqualTo(SimulationService.ACCOUNT_COUNT / 50);
        // 500 accounts spread over 100 customers, 5 each (so customer history reports are realistic).
        assertThat(count("""
                SELECT count(*) FROM (SELECT customer_id FROM account WHERE account_id LIKE 'ACC9%'
                                      GROUP BY customer_id HAVING count(*) = 5) per_customer"""))
                .isEqualTo(SimulationService.ACCOUNT_COUNT / SimulationRepository.ACCOUNTS_PER_CUSTOMER);
    }
}
