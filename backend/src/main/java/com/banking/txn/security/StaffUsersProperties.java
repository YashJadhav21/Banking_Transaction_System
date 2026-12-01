package com.banking.txn.security;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.List;
import java.util.Optional;

/**
 * The bank staff who may log in, read from application.yml (banking.security.users).
 * Passwords are stored as BCrypt hashes, never in plain text.
 *
 * Roles:
 *   TELLER     - everything except changing an account's status
 *   SUPERVISOR - additionally changes account status and may run the simulator
 */
@ConfigurationProperties(prefix = "banking.security")
public record StaffUsersProperties(List<StaffUser> users) {

    public record StaffUser(String username, String password, String displayName, String role) {
    }

    public Optional<StaffUser> find(String username) {
        return users.stream().filter(u -> u.username().equals(username)).findFirst();
    }
}
