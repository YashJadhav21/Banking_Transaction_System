package com.banking.txn.simulation;

import com.banking.txn.domain.TransactionRequest;
import com.banking.txn.domain.TransactionType;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** Unit tests: no database needed. */
class WorkloadGeneratorTest {

    @Test
    void sameSeedGivesTheSameWorkload() {
        assertThat(WorkloadGenerator.generate(5_000, 500, 7))
                .isEqualTo(WorkloadGenerator.generate(5_000, 500, 7));
        assertThat(WorkloadGenerator.generate(5_000, 500, 7))
                .isNotEqualTo(WorkloadGenerator.generate(5_000, 500, 8));
    }

    @Test
    void containsEveryKindOfRequestInRoughlyTheIntendedMix() {
        List<TransactionRequest> workload = WorkloadGenerator.generate(50_000, 500, 42);

        assertThat(workload).hasSize(50_000);
        long duplicates = workload.size() - workload.stream().map(TransactionRequest::transactionId).distinct().count();
        long negative = workload.stream().filter(r -> r.amount().signum() < 0).count();
        long unknown = workload.stream().filter(r -> WorkloadGenerator.UNKNOWN_ACCOUNT.equals(r.sourceAccount())
                || WorkloadGenerator.UNKNOWN_ACCOUNT.equals(r.destinationAccount())).count();
        long transfers = workload.stream().filter(r -> r.type() == TransactionType.TRANSFER).count();

        // Expected about 2% / 1% / 1% / 40%; generous bounds because it is random.
        assertThat(duplicates).isBetween(700L, 1_300L);
        assertThat(negative).isBetween(300L, 700L);
        assertThat(unknown).isBetween(300L, 700L);
        assertThat(transfers).isBetween(18_000L, 22_000L);
    }

    @Test
    void transfersNeverUseTheSameAccountTwice() {
        assertThat(WorkloadGenerator.generate(20_000, 500, 42))
                .filteredOn(r -> r.type() == TransactionType.TRANSFER)
                .allSatisfy(r -> assertThat(r.sourceAccount()).isNotEqualTo(r.destinationAccount()));
    }

    @Test
    void accountIdsMatchTheDatabaseFormat() {
        assertThat(SimulationRepository.accountId(1)).isEqualTo("ACC9000001");
        assertThat(SimulationRepository.accountId(500)).isEqualTo("ACC9000500");
    }
}
