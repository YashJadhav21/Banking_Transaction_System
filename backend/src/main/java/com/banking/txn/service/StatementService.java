package com.banking.txn.service;

import com.banking.txn.domain.Account;
import com.banking.txn.domain.AccountStatement;
import com.banking.txn.domain.AccountSummary;
import com.banking.txn.domain.StatementLine;
import com.banking.txn.exception.InvalidAccountOperationException;
import com.banking.txn.repository.AccountQueryRepository;
import com.banking.txn.repository.StatementRepository;
import com.banking.txn.repository.StatementRepository.Entry;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

@Service
public class StatementService {

    private final AccountService accountService;
    private final AccountQueryRepository accountQueries;
    private final StatementRepository statements;

    public StatementService(AccountService accountService, AccountQueryRepository accountQueries,
                            StatementRepository statements) {
        this.accountService = accountService;
        this.accountQueries = accountQueries;
        this.statements = statements;
    }

    /**
     * Builds the statement from two queries (opening balance, then entries).
     *
     * REPEATABLE READ makes both queries read the same snapshot of the database. Under
     * the default READ COMMITTED, a transaction committing between the two queries
     * could make the opening balance and the entries disagree.
     */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public AccountStatement statement(String accountId, LocalDate fromDate, LocalDate toDate) {
        if (fromDate.isAfter(toDate)) {
            throw new InvalidAccountOperationException("The start date must not be after the end date");
        }
        Account account = accountService.getAccount(accountId);
        String customerName = accountQueries.findAccountsOfCustomer(account.customerId()).stream()
                .findFirst().map(AccountSummary::customerName).orElse("");

        BigDecimal opening = statements.openingBalance(accountId, fromDate);
        List<Entry> entries = statements.entries(accountId, fromDate, toDate, opening);

        BigDecimal credits = BigDecimal.ZERO;
        BigDecimal debits = BigDecimal.ZERO;
        for (Entry entry : entries) {
            if (entry.credit() != null) credits = credits.add(entry.credit());
            if (entry.debit() != null) debits = debits.add(entry.debit());
        }

        List<StatementLine> lines = entries.stream()
                .map(e -> new StatementLine(e.postedAt(), e.transactionId(), e.type(), describe(e), e.channel(),
                        e.debit(), e.credit(), e.balance()))
                .toList();

        return new AccountStatement(accountId, customerName, account.accountType(), account.status(),
                fromDate, toDate, opening, credits, debits, opening.add(credits).subtract(debits), lines);
    }

    /** The text a customer would read on a statement line. */
    private static String describe(Entry entry) {
        return switch (entry.type()) {
            case DEPOSIT -> "Deposit";
            case WITHDRAWAL -> "Withdrawal";
            case TRANSFER -> entry.debit() != null
                    ? "Transfer to " + entry.counterparty()
                    : "Transfer from " + entry.counterparty();
        };
    }
}
