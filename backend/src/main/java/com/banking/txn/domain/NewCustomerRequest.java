package com.banking.txn.domain;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Body of POST /api/customers. Mirrors the CHECK constraints of the customer table. */
public record NewCustomerRequest(
        @NotBlank @Size(max = 100) String fullName,
        @NotBlank @Size(max = 254) @Email(regexp = "^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$") String email,
        @Pattern(regexp = "^[+0-9][0-9 -]{6,19}$", message = "must be a phone number such as +91-9876543210")
        String phone) {
}
