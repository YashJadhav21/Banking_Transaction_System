package com.banking.txn.exception;

/** Answered with 404. */
public class CustomerNotFoundException extends RuntimeException {

    public CustomerNotFoundException(long customerId) {
        super("Customer " + customerId + " does not exist");
    }
}
