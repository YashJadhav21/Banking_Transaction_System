package com.banking.txn.api;

import com.banking.txn.domain.Account;
import com.banking.txn.domain.AccountStatement;
import com.banking.txn.domain.AccountStatus;
import com.banking.txn.domain.AccountSummary;
import com.banking.txn.domain.OpenAccountRequest;
import com.banking.txn.domain.OpenAccountResult;
import com.banking.txn.domain.PageResult;
import com.banking.txn.domain.StatusChange;
import com.banking.txn.domain.StatusChangeRequest;
import com.banking.txn.domain.TransactionDetails;
import com.banking.txn.repository.AccountQueryRepository;
import com.banking.txn.repository.TransactionQueryRepository;
import com.banking.txn.service.AccountService;
import com.banking.txn.service.StatementService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/**
 * Account endpoints. Reads with no business rules (list, history) go straight to the
 * query repositories; operations that change data go through AccountService.
 * Invalid paging or dates are answered with 400.
 */
@RestController
@RequestMapping("/api/accounts")
public class AccountController {

    private final AccountService accountService;
    private final StatementService statementService;
    private final AccountQueryRepository accountQueries;
    private final TransactionQueryRepository transactionQueries;

    public AccountController(AccountService accountService, StatementService statementService,
                             AccountQueryRepository accountQueries, TransactionQueryRepository transactionQueries) {
        this.accountService = accountService;
        this.statementService = statementService;
        this.accountQueries = accountQueries;
        this.transactionQueries = transactionQueries;
    }

    /** Paged account list. search matches part of the account id or the customer name. */
    @GetMapping
    public PageResult<AccountSummary> list(@RequestParam(required = false) String search,
                                           @RequestParam(required = false) AccountStatus status,
                                           @RequestParam(defaultValue = "0") @Min(0) int page,
                                           @RequestParam(defaultValue = "25") @Min(1) @Max(100) int size) {
        return accountQueries.findAccounts(search, status, page, size);
    }

    /** Opens an account (201). 404 if the customer does not exist. */
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public OpenAccountResult open(@Valid @RequestBody OpenAccountRequest request) {
        return accountService.openAccount(request);
    }

    /** Returns the account and its current balance; 404 if it does not exist. */
    @GetMapping("/{accountId}")
    public Account get(@PathVariable String accountId) {
        return accountService.getAccount(accountId);
    }

    /** The account's latest transactions (as source or destination), newest first. */
    @GetMapping("/{accountId}/transactions")
    public List<TransactionDetails> history(@PathVariable String accountId,
                                            @RequestParam(defaultValue = "50") @Min(1) @Max(500) int limit) {
        accountService.getAccount(accountId); // 404 for an unknown account instead of an empty list
        return transactionQueries.findAccountHistory(accountId, limit);
    }

    /** Statement for a date range, both days inclusive (yyyy-MM-dd). */
    @GetMapping("/{accountId}/statement")
    public AccountStatement statement(@PathVariable String accountId,
                                      @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                      @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return statementService.statement(accountId, from, to);
    }

    /**
     * Supervisor only (see SecurityConfig). Records the change with the user's name.
     * 422 if a business rule forbids the change.
     */
    @PutMapping("/{accountId}/status")
    public Account changeStatus(@PathVariable String accountId, @Valid @RequestBody StatusChangeRequest request,
                                Authentication authentication) {
        return accountService.changeStatus(accountId, request, authentication.getName());
    }

    @GetMapping("/{accountId}/status-history")
    public List<StatusChange> statusHistory(@PathVariable String accountId) {
        return accountService.statusHistory(accountId);
    }
}
