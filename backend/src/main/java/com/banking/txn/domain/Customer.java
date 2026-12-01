package com.banking.txn.domain;

import java.time.OffsetDateTime;

/** A customer of the bank. */
public record Customer(
        long customerId,
        String fullName,
        String email,
        String phone,
        OffsetDateTime createdAt) {
}
