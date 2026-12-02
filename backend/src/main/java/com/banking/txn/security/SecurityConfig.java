package com.banking.txn.security;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;

import java.util.List;

/**
 * Who may call what.
 *
 * - Login is HTTP Basic: the dashboard sends the username and password in the
 *   Authorization header of every request. The server keeps no session (STATELESS).
 * - CSRF protection is off because it protects cookie-based sessions; we use no
 *   cookies, and a browser never adds an Authorization header to a request on its own.
 * - A 401 is returned without the "WWW-Authenticate" header, so the browser does not
 *   pop up its own login box; the dashboard shows its login page instead.
 * - Roles: TELLER posts transactions and serves customers. SUPERVISOR (the branch
 *   manager) can also freeze/reactivate accounts, run the simulator and open the
 *   five management reports. The rules are enforced here, on the server; the
 *   dashboard only hides what the user may not open.
 */
@Configuration
@EnableConfigurationProperties(StaffUsersProperties.class)
public class SecurityConfig {

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
                .csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .httpBasic(basic -> basic.authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
                .authorizeHttpRequests(auth -> auth
                        // public: health check (used by Docker and the dashboard) and the API documentation
                        .requestMatchers("/actuator/health", "/swagger-ui.html", "/swagger-ui/**", "/v3/api-docs/**")
                        .permitAll()
                        // supervisor only
                        .requestMatchers(HttpMethod.PUT, "/api/accounts/*/status").hasRole("SUPERVISOR")
                        .requestMatchers("/api/simulations/**").hasRole("SUPERVISOR")
                        // The dashboard tiles and charts are for every staff member...
                        .requestMatchers(HttpMethod.GET, "/api/reports/overview", "/api/reports/daily-activity",
                                "/api/reports/channels").authenticated()
                        // ...but the five management reports are for supervisors (managers) only.
                        .requestMatchers("/api/reports/**").hasRole("SUPERVISOR")
                        // everything else: any logged-in staff member
                        .anyRequest().authenticated());
        return http.build();
    }

    @Bean
    UserDetailsService staffUsers(StaffUsersProperties properties) {
        List<UserDetails> users = properties.users().stream()
                .map(user -> User.withUsername(user.username())
                        .password(user.password())
                        .roles(user.role())
                        .build())
                .toList();
        return new InMemoryUserDetailsManager(users);
    }

    /** Understands "{bcrypt}$2a$10$..." style hashes. */
    @Bean
    PasswordEncoder passwordEncoder() {
        return PasswordEncoderFactories.createDelegatingPasswordEncoder();
    }
}
