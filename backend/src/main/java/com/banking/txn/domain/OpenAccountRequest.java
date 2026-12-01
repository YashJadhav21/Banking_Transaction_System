package com.banking.txn.domain;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

import java.math.BigDecimal;

/**
 * Body of POST /api/accounts. initialDeposit is optional; when given it is posted as
 * a normal DEPOSIT through the transaction engine, so it is validated and audited
 * like any other transaction.
 */
public record OpenAccountRequest(
        @NotNull Long customerId,
        @NotNull @Pattern(regexp = "SAVINGS|CURRENT", message = "must be SAVINGS or CURRENT") String accountType,
        @DecimalMin("0.00") @Digits(integer = 17, fraction = 2) BigDecimal initialDeposit) {
}
