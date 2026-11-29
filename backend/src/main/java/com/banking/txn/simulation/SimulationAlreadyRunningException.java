package com.banking.txn.simulation;

/** Only one simulation may run at a time, because each run resets the same data. */
public class SimulationAlreadyRunningException extends RuntimeException {

    public SimulationAlreadyRunningException() {
        super("A simulation is already running. Try again when it has finished.");
    }
}
