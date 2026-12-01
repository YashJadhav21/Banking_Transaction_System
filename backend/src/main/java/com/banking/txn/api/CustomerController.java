package com.banking.txn.api;

import com.banking.txn.domain.AccountSummary;
import com.banking.txn.domain.Customer;
import com.banking.txn.domain.CustomerProfile;
import com.banking.txn.domain.CustomerSummary;
import com.banking.txn.domain.NewCustomerRequest;
import com.banking.txn.domain.PageResult;
import com.banking.txn.repository.AccountQueryRepository;
import com.banking.txn.service.CustomerService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** Customer management: list, Customer 360 profile, and registering new customers. */
@RestController
@RequestMapping("/api/customers")
public class CustomerController {

    private final CustomerService customerService;
    private final AccountQueryRepository accountQueries;

    public CustomerController(CustomerService customerService, AccountQueryRepository accountQueries) {
        this.customerService = customerService;
        this.accountQueries = accountQueries;
    }

    /** Paged list. search matches part of the name, email or phone. */
    @GetMapping
    public PageResult<CustomerSummary> list(@RequestParam(required = false) String search,
                                            @RequestParam(defaultValue = "0") @Min(0) int page,
                                            @RequestParam(defaultValue = "25") @Min(1) @Max(100) int size) {
        return accountQueries.findCustomers(search, page, size);
    }

    /** 201 with the new customer; 409 if the email is already registered; 400 for invalid input. */
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Customer create(@Valid @RequestBody NewCustomerRequest request) {
        return customerService.create(request);
    }

    /** Customer 360: details, all accounts and totals. 404 if unknown. */
    @GetMapping("/{customerId}")
    public CustomerProfile profile(@PathVariable long customerId) {
        return customerService.profile(customerId);
    }

    @GetMapping("/{customerId}/accounts")
    public List<AccountSummary> accounts(@PathVariable long customerId) {
        return accountQueries.findAccountsOfCustomer(customerId);
    }
}
