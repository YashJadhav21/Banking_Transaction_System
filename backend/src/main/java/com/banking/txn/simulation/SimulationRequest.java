package com.banking.txn.simulation;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * Body of POST /api/simulations. Every field is optional. An empty body {} runs the
 * assignment's benchmark: 50,000 transactions with 1, 5, 10 and 20 workers.
 */
public record SimulationRequest(
        @Min(1) @Max(200_000) Integer transactionCount,
        @Size(min = 1, max = 10) List<@NotNull @Min(1) @Max(64) Integer> workerCounts,
        Long seed) {

    public SimulationRequest {
        if (transactionCount == null) {
            transactionCount = 50_000;
        }
        if (workerCounts == null) {
            workerCounts = List.of(1, 5, 10, 20);
        }
        if (seed == null) {
            seed = 42L;
        }
    }
}
