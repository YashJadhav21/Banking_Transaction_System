package com.banking.txn.api;

import com.banking.txn.exception.CustomerNotFoundException;
import com.banking.txn.exception.DuplicateCustomerException;
import com.banking.txn.exception.InvalidAccountOperationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/**
 * HTTP answers for the customer and account operations used by the staff console
 * (problem-detail JSON, like GlobalExceptionHandler).
 */
@RestControllerAdvice
public class ConsoleExceptionHandler {

    @ExceptionHandler(CustomerNotFoundException.class)
    public ProblemDetail handleCustomerNotFound(CustomerNotFoundException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, e.getMessage());
    }

    @ExceptionHandler(DuplicateCustomerException.class)
    public ProblemDetail handleDuplicateCustomer(DuplicateCustomerException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, e.getMessage());
    }

    @ExceptionHandler(InvalidAccountOperationException.class)
    public ProblemDetail handleInvalidAccountOperation(InvalidAccountOperationException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.UNPROCESSABLE_ENTITY, e.getMessage());
    }
}
