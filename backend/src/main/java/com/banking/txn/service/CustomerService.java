package com.banking.txn.service;

import com.banking.txn.domain.AccountStatus;
import com.banking.txn.domain.AccountSummary;
import com.banking.txn.domain.Customer;
import com.banking.txn.domain.CustomerProfile;
import com.banking.txn.domain.NewCustomerRequest;
import com.banking.txn.exception.CustomerNotFoundException;
import com.banking.txn.exception.DuplicateCustomerException;
import com.banking.txn.repository.AccountQueryRepository;
import com.banking.txn.repository.CustomerRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.List;

import static net.logstash.logback.argument.StructuredArguments.kv;

@Service
public class CustomerService {

    private static final Logger log = LoggerFactory.getLogger(CustomerService.class);

    private final CustomerRepository customers;
    private final AccountQueryRepository accountQueries;

    public CustomerService(CustomerRepository customers, AccountQueryRepository accountQueries) {
        this.customers = customers;
        this.accountQueries = accountQueries;
    }

    /** Registers a new customer. The database's unique email index decides duplicates. */
    public Customer create(NewCustomerRequest request) {
        try {
            Customer customer = customers.insert(request);
            log.info("Customer created {}", kv("customerId", customer.customerId()));
            return customer;
        } catch (DuplicateKeyException e) {
            throw new DuplicateCustomerException();
        }
    }

    public Customer get(long customerId) {
        return customers.findById(customerId).orElseThrow(() -> new CustomerNotFoundException(customerId));
    }

    /** "Customer 360": the customer, all accounts, how many are active, and the total balance. */
    public CustomerProfile profile(long customerId) {
        Customer customer = get(customerId);
        List<AccountSummary> accounts = accountQueries.findAccountsOfCustomer(customerId);
        int active = (int) accounts.stream().filter(a -> a.status() == AccountStatus.ACTIVE).count();
        BigDecimal total = accounts.stream().map(AccountSummary::balance).reduce(BigDecimal.ZERO, BigDecimal::add);
        return new CustomerProfile(customer, accounts, active, total);
    }
}
