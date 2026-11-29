package com.banking.txn.service;

import com.banking.txn.IntegrationTest;
import com.banking.txn.domain.ErrorCategory;
import com.banking.txn.domain.TransactionRequest;
import com.banking.txn.domain.TransactionResult;
import com.banking.txn.domain.TransactionStatus;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Proves "all or nothing": if the database fails halfway through a transfer, the
 * steps already done are undone too.
 *
 * The fault is injected with a database trigger that raises an error at a chosen
 * step. This simulates a real database failure without changing or mocking any
 * application code.
 */
class RollbackTest extends IntegrationTest {

    @Autowired
    private TransactionService service;

    @AfterEach
    void removeFaults() {
        jdbc.execute("DROP TRIGGER IF EXISTS fail_credit ON account");
        jdbc.execute("DROP TRIGGER IF EXISTS fail_audit ON transaction_audit");
        jdbc.execute("DROP FUNCTION IF EXISTS raise_injected_fault()");
    }

    @Test
    void failureWhenCreditingUndoesTheDebit() {
        createAccount("ACC1000001", "10000.00");
        createAccount("ACC1000002", "500.00");
        injectFault("""
                CREATE TRIGGER fail_credit BEFORE UPDATE ON account FOR EACH ROW
                WHEN (NEW.account_id = 'ACC1000002' AND NEW.balance > OLD.balance)
                EXECUTE FUNCTION raise_injected_fault()""");

        // The debit of ACC1000001 runs first and succeeds; then the credit fails.
        TransactionResult result = service.process(
                TransactionRequest.transfer("TXN-RB1", "ACC1000001", "ACC1000002", new BigDecimal("2500")));

        assertNothingChangedAndFailureRecorded(result, "TXN-RB1");
    }

    @Test
    void failureWhenWritingTheAuditUndoesBothBalanceChanges() {
        createAccount("ACC1000001", "10000.00");
        createAccount("ACC1000002", "500.00");
        injectFault("""
                CREATE TRIGGER fail_audit BEFORE INSERT ON transaction_audit FOR EACH ROW
                WHEN (NEW.event = 'SUCCESS')
                EXECUTE FUNCTION raise_injected_fault()""");

        // Both balances are updated, then the last step (the audit row) fails.
        TransactionResult result = service.process(
                TransactionRequest.transfer("TXN-RB2", "ACC1000001", "ACC1000002", new BigDecimal("2500")));

        assertNothingChangedAndFailureRecorded(result, "TXN-RB2");
    }

    private void injectFault(String createTrigger) {
        jdbc.execute("""
                CREATE FUNCTION raise_injected_fault() RETURNS trigger LANGUAGE plpgsql AS $$
                BEGIN
                    RAISE EXCEPTION 'injected fault for rollback test';
                END $$""");
        jdbc.execute(createTrigger);
    }

    private void assertNothingChangedAndFailureRecorded(TransactionResult result, String transactionId) {
        // The caller is told it failed, as a technical problem.
        assertThat(result.status()).isEqualTo(TransactionStatus.FAILED);
        assertThat(result.errorCategory()).isEqualTo(ErrorCategory.SYSTEM_ERROR);

        // No money moved: the debit (and credit) were rolled back together.
        assertThat(balanceOf("ACC1000001")).isEqualByComparingTo("10000.00");
        assertThat(balanceOf("ACC1000002")).isEqualByComparingTo("500.00");

        // The failure is still on record, written in its own transaction after the rollback.
        assertThat(count("SELECT count(*) FROM transaction WHERE transaction_id = ? AND status = 'FAILED'",
                transactionId)).isEqualTo(1);
        assertThat(count("SELECT count(*) FROM failed_transaction WHERE transaction_id = ? "
                + "AND error_category = 'SYSTEM_ERROR'", transactionId)).isEqualTo(1);
        assertThat(count("SELECT count(*) FROM transaction_audit WHERE transaction_id = ? AND event = 'SUCCESS'",
                transactionId)).isZero();
    }
}
