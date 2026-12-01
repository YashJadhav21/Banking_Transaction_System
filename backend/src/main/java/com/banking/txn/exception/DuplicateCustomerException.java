package com.banking.txn.exception;

/** Answered with 409: the email belongs to an existing customer (unique, case-insensitive). */
public class DuplicateCustomerException extends RuntimeException {

    public DuplicateCustomerException() {
        super("A customer with this email address already exists");
    }
}
