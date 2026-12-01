package com.banking.txn.exception;

/** Answered with 422: an account operation breaks a business rule (e.g. closing an account that still has money). */
public class InvalidAccountOperationException extends RuntimeException {

    public InvalidAccountOperationException(String message) {
        super(message);
    }
}
