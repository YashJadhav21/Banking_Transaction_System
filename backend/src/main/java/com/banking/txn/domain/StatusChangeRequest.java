package com.banking.txn.domain;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Body of PUT /api/accounts/{id}/status. A reason is mandatory for the audit trail. */
public record StatusChangeRequest(
        @NotNull AccountStatus status,
        @NotBlank @Size(max = 200) String reason) {
}
