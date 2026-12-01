package com.banking.txn.domain;

/** The new account, and the outcome of its opening deposit (null when there was none). */
public record OpenAccountResult(
        Account account,
        TransactionResult openingDeposit) {
}
