package com.banking.txn.api;

import com.banking.txn.simulation.SimulationRequest;
import com.banking.txn.simulation.SimulationResult;
import com.banking.txn.simulation.SimulationService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/simulations")
public class SimulationController {

    private final SimulationService simulationService;

    public SimulationController(SimulationService simulationService) {
        this.simulationService = simulationService;
    }

    /**
     * Runs the workload once per worker count and returns one result per run.
     * WARNING: each run resets the data, so all transaction history is deleted.
     * The call returns when every run has finished (a few minutes for 50,000 x 4).
     * 409 if a simulation is already running.
     */
    @PostMapping
    public List<SimulationResult> run(@Valid @RequestBody SimulationRequest request) {
        return simulationService.runBenchmark(request);
    }

    /** Results of the most recent benchmark (empty until one has run). */
    @GetMapping("/latest")
    public List<SimulationResult> latest() {
        return simulationService.latestResults();
    }
}
