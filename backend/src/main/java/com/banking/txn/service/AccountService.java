package com.banking.txn.service;

import com.banking.txn.domain.Account;
import com.banking.txn.domain.AccountStatus;
import com.banking.txn.domain.Channel;
import com.banking.txn.domain.OpenAccountRequest;
import com.banking.txn.domain.OpenAccountResult;
import com.banking.txn.domain.StatusChange;
import com.banking.txn.domain.StatusChangeRequest;
import com.banking.txn.domain.TransactionRequest;
import com.banking.txn.domain.TransactionResult;
import com.banking.txn.domain.TransactionType;
import com.banking.txn.exception.AccountNotFoundException;
import com.banking.txn.exception.CustomerNotFoundException;
import com.banking.txn.exception.InvalidAccountOperationException;
import com.banking.txn.repository.AccountRepository;
import com.banking.txn.repository.AccountStatusHistoryRepository;
import com.banking.txn.repository.CustomerRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;

import static net.logstash.logback.argument.StructuredArguments.kv;

@Service
public class AccountService {

    private static final Logger log = LoggerFactory.getLogger(AccountService.class);

    private final AccountRepository accounts;
    private final CustomerRepository customers;
    private final AccountStatusHistoryRepository statusHistory;
    private final TransactionService transactionService;

    public AccountService(AccountRepository accounts, CustomerRepository customers,
                          AccountStatusHistoryRepository statusHistory, TransactionService transactionService) {
        this.accounts = accounts;
        this.customers = customers;
        this.statusHistory = statusHistory;
        this.transactionService = transactionService;
    }

    public Account getAccount(String accountId) {
        return accounts.findById(accountId)
                .orElseThrow(() -> new AccountNotFoundException("Account does not exist"));
    }

    /**
     * Opens an account with a zero balance, then posts the opening deposit (if any)
     * through the normal transaction engine.
     *
     * The two steps are deliberately separate: the account must exist (committed)
     * before money can be deposited into it, and the deposit then gets the same
     * validation, locking, idempotency and audit as every other transaction.
     * Its transaction id is "OPEN-<account number>".
     */
    public OpenAccountResult openAccount(OpenAccountRequest request) {
        if (customers.findById(request.customerId()).isEmpty()) {
            throw new CustomerNotFoundException(request.customerId());
        }
        String accountId = accounts.create(request.customerId(), request.accountType());
        log.info("Account opened {} {}", kv("accountId", accountId), kv("customerId", request.customerId()));

        TransactionResult deposit = null;
        BigDecimal amount = request.initialDeposit();
        if (amount != null && amount.signum() > 0) {
            deposit = transactionService.process(new TransactionRequest(
                    "OPEN-" + accountId, TransactionType.DEPOSIT, null, accountId, amount, Channel.BRANCH));
        }
        return new OpenAccountResult(getAccount(accountId), deposit);
    }

    /**
     * Changes the account status and records who did it and why.
     *
     * The account row is locked first (SELECT ... FOR UPDATE), exactly like a money
     * transaction does, so a status change waits for any transaction in progress on
     * the account and no transaction can see a half-finished change.
     *
     * Rules: a closed account cannot be reopened, and an account can only be closed
     * when its balance is zero (the money must be paid out first).
     */
    @Transactional
    public Account changeStatus(String accountId, StatusChangeRequest request, String changedBy) {
        Account account = accounts.findByIdForUpdate(accountId)
                .orElseThrow(() -> new AccountNotFoundException("Account does not exist"));
        AccountStatus newStatus = request.status();

        if (account.status() == newStatus) {
            throw new InvalidAccountOperationException("Account is already " + newStatus);
        }
        if (account.status() == AccountStatus.CLOSED) {
            throw new InvalidAccountOperationException("A closed account cannot be reopened");
        }
        if (newStatus == AccountStatus.CLOSED && account.balance().signum() != 0) {
            throw new InvalidAccountOperationException(
                    "The balance must be zero before the account can be closed (current balance "
                            + account.balance().toPlainString() + ")");
        }

        accounts.updateStatus(accountId, newStatus);
        statusHistory.insert(accountId, account.status(), newStatus, request.reason().trim(), changedBy);
        log.info("Account status changed {} {} {}", kv("accountId", accountId),
                kv("oldStatus", account.status()), kv("newStatus", newStatus));
        return getAccount(accountId);
    }

    public List<StatusChange> statusHistory(String accountId) {
        getAccount(accountId); // 404 for an unknown account
        return statusHistory.findByAccount(accountId);
    }
}
