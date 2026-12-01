package com.banking.txn.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.MDC;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/**
 * Adds the logged-in staff user to every log line written while handling a request
 * (MDC field "user"), so logs show who posted a transaction or changed an account.
 * Runs after Spring Security has identified the user.
 */
@Component
public class CurrentUserLogFilter extends OncePerRequestFilter {

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.isAuthenticated()) {
            MDC.put("user", authentication.getName());
        }
        try {
            chain.doFilter(request, response);
        } finally {
            MDC.remove("user"); // request threads are reused
        }
    }
}
