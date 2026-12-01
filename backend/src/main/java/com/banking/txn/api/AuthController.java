package com.banking.txn.api;

import com.banking.txn.security.StaffUsersProperties;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The dashboard's login check: it calls this with the entered username and
 * password. 200 = credentials are valid (and here is who you are); 401 = wrong login.
 */
@RestController
public class AuthController {

    private final StaffUsersProperties staff;

    public AuthController(StaffUsersProperties staff) {
        this.staff = staff;
    }

    public record CurrentUser(String username, String displayName, String role) {
    }

    @GetMapping("/api/auth/me")
    public CurrentUser me(Authentication authentication) {
        String username = authentication.getName();
        return staff.find(username)
                .map(user -> new CurrentUser(user.username(), user.displayName(), user.role()))
                .orElse(new CurrentUser(username, username, "UNKNOWN"));
    }
}
