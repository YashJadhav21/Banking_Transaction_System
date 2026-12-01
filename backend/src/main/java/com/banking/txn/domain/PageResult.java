package com.banking.txn.domain;

import java.util.List;

/** One page of a longer list. page starts at 0; total is the number of rows across all pages. */
public record PageResult<T>(
        List<T> items,
        int page,
        int size,
        long total) {
}
