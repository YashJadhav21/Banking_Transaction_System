package com.banking.txn.api;

import com.banking.txn.domain.AuditTrailEntry;
import com.banking.txn.domain.ErrorCategory;
import com.banking.txn.domain.PageResult;
import com.banking.txn.domain.TransactionDetails;
import com.banking.txn.domain.TransactionFilter;
import com.banking.txn.domain.TransactionRequest;
import com.banking.txn.domain.TransactionResult;
import com.banking.txn.domain.TransactionStatus;
import com.banking.txn.domain.TransactionType;
import com.banking.txn.repository.TransactionQueryRepository;
import com.banking.txn.service.TransactionService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/transactions")
public class TransactionController {

    private final TransactionService transactionService;
    private final TransactionQueryRepository transactionQueries;

    public TransactionController(TransactionService transactionService,
                                 TransactionQueryRepository transactionQueries) {
        this.transactionService = transactionService;
        this.transactionQueries = transactionQueries;
    }

    /**
     * Processes a deposit, withdrawal or transfer.
     * 200 SUCCESS · 409 duplicate id · 422 rejected by a business rule · 503 technical failure.
     * Malformed requests (missing fields, bad JSON) get 400 from {@link GlobalExceptionHandler}.
     */
    @PostMapping
    public ResponseEntity<TransactionResult> submit(@Valid @RequestBody TransactionRequest request) {
        TransactionResult result = transactionService.process(request);
        return ResponseEntity.status(httpStatusFor(result)).body(result);
    }

    /**
     * Paged list, newest first. Every filter is optional. exceptionsOnly=true returns
     * only REJECTED and FAILED transactions (the exceptions desk). Dates are inclusive.
     */
    @GetMapping
    public PageResult<TransactionDetails> list(
            @RequestParam(required = false) TransactionStatus status,
            @RequestParam(required = false) TransactionType type,
            @RequestParam(required = false) ErrorCategory category,
            @RequestParam(required = false) String account,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "false") boolean exceptionsOnly,
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "25") @Min(1) @Max(100) int size) {
        TransactionFilter filter = new TransactionFilter(status, type, category, account, search, from, to, exceptionsOnly);
        return transactionQueries.findTransactions(filter, page, size);
    }

    @GetMapping("/{transactionId}")
    public ResponseEntity<TransactionDetails> get(@PathVariable String transactionId) {
        return transactionService.findTransaction(transactionId)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    /** Every audit event of the transaction, including duplicate attempts. Empty if unknown. */
    @GetMapping("/{transactionId}/audit")
    public List<AuditTrailEntry> audit(@PathVariable String transactionId) {
        return transactionQueries.findAuditTrail(transactionId);
    }

    private static HttpStatus httpStatusFor(TransactionResult result) {
        return switch (result.status()) {
            case SUCCESS -> HttpStatus.OK;
            case REJECTED -> result.errorCategory() == ErrorCategory.DUPLICATE_TRANSACTION
                    ? HttpStatus.CONFLICT
                    : HttpStatus.UNPROCESSABLE_ENTITY;
            case FAILED -> HttpStatus.SERVICE_UNAVAILABLE;
        };
    }
}
