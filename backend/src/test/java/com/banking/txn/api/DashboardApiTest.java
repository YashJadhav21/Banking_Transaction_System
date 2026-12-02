package com.banking.txn.api;

import com.banking.txn.IntegrationTest;
import com.banking.txn.domain.TransactionRequest;
import com.banking.txn.service.TransactionService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The read-only endpoints used by the dashboard: lists, history, audit trail and reports.
 *
 * Data: three accounts, then
 *   TXN-1 deposit 1,000 to ACC1000002            SUCCESS
 *   TXN-2 transfer 4,000 ACC1000001 -> ACC1000002 SUCCESS
 *   TXN-3 withdrawal 99,999 from ACC1000003       REJECTED (account is inactive)
 *   TXN-2 again                                   duplicate attempt (no new row)
 */
@WithMockUser // every API call needs a logged-in staff user; SecurityTest covers the login itself
class DashboardApiTest extends IntegrationTest {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private TransactionService service;

    @BeforeEach
    void createData() {
        createAccount("ACC1000001", "10000.00");
        createAccount("ACC1000002", "500.00");
        createAccount("ACC1000003", "50.00", "INACTIVE");
        service.process(TransactionRequest.deposit("TXN-1", "ACC1000002", new BigDecimal("1000")));
        service.process(TransactionRequest.transfer("TXN-2", "ACC1000001", "ACC1000002", new BigDecimal("4000")));
        service.process(TransactionRequest.withdrawal("TXN-3", "ACC1000003", new BigDecimal("99999")));
        service.process(TransactionRequest.transfer("TXN-2", "ACC1000001", "ACC1000002", new BigDecimal("4000")));
    }

    @Test
    void accountListIsPagedAndFiltered() throws Exception {
        mvc.perform(get("/api/accounts").param("size", "2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(3))
                .andExpect(jsonPath("$.items", hasSize(2)))
                .andExpect(jsonPath("$.items[0].accountId").value("ACC1000001"))
                .andExpect(jsonPath("$.items[0].customerName").value("Test Customer"));

        mvc.perform(get("/api/accounts").param("status", "INACTIVE"))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].accountId").value("ACC1000003"));

        mvc.perform(get("/api/accounts").param("search", "0002"))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].balance").value(5500.00));
    }

    @Test
    void invalidPagingIsRejectedWith400() throws Exception {
        mvc.perform(get("/api/accounts").param("size", "0")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/transactions").param("status", "NOT_A_STATUS")).andExpect(status().isBadRequest());
    }

    @Test
    void accountHistoryShowsBothDirectionsNewestFirst() throws Exception {
        mvc.perform(get("/api/accounts/ACC1000002/transactions"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].transactionId").value("TXN-2"))
                .andExpect(jsonPath("$[1].transactionId").value("TXN-1"));

        mvc.perform(get("/api/accounts/ACC9999999/transactions")).andExpect(status().isNotFound());
    }

    @Test
    void transactionListFiltersByStatus() throws Exception {
        mvc.perform(get("/api/transactions"))
                .andExpect(jsonPath("$.total").value(3));   // the duplicate added no row

        mvc.perform(get("/api/transactions").param("status", "REJECTED"))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].transactionId").value("TXN-3"))
                .andExpect(jsonPath("$.items[0].errorCategory").value("ACCOUNT_INACTIVE"));
    }

    @Test
    void auditTrailIncludesTheDuplicateAttempt() throws Exception {
        mvc.perform(get("/api/transactions/TXN-2/audit"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].event").value("SUCCESS"))
                .andExpect(jsonPath("$[0].sourceBalanceAfter").value(6000.00))
                .andExpect(jsonPath("$[1].event").value("DUPLICATE_ATTEMPT"));
    }

    @Test
    @WithMockUser(roles = "SUPERVISOR") // the five reports are for supervisors only
    void reportsMatchTheData() throws Exception {
        mvc.perform(get("/api/reports/overview"))
                .andExpect(jsonPath("$.accounts").value(3))
                .andExpect(jsonPath("$.transactions").value(3))
                .andExpect(jsonPath("$.succeeded").value(2))
                .andExpect(jsonPath("$.rejected").value(1))
                .andExpect(jsonPath("$.totalBalance").value(11550.00));

        // ACC1000002 took part in both successful transactions (1,000 + 4,000).
        mvc.perform(get("/api/reports/top-accounts"))
                .andExpect(jsonPath("$[0].accountId").value("ACC1000002"))
                .andExpect(jsonPath("$[0].transactionCount").value(2))
                .andExpect(jsonPath("$[0].totalVolume").value(5000.00));

        mvc.perform(get("/api/reports/failures"))
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].errorCategory").value("ACCOUNT_INACTIVE"))
                .andExpect(jsonPath("$[0].pctOfAllFailures").value(100.00));

        mvc.perform(get("/api/reports/daily-amounts"))
                .andExpect(jsonPath("$", hasSize(2)));     // DEPOSIT and TRANSFER, today

        mvc.perform(get("/api/reports/busy-accounts").param("minTransactions", "1"))
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].accountId").value("ACC1000002"));
    }

    @Test
    @WithMockUser(roles = "SUPERVISOR") // report 5 is for supervisors only
    void customerHistoryAndSearch() throws Exception {
        Long customerId = jdbc.queryForObject(
                "SELECT customer_id FROM account WHERE account_id = 'ACC1000001'", Long.class);

        mvc.perform(get("/api/reports/customers/" + customerId + "/history"))
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].transactionId").value("TXN-2"))
                .andExpect(jsonPath("$[0].direction").value("DEBIT"));

        mvc.perform(get("/api/customers").param("search", "acc1000001@"))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].accountCount").value(1))
                .andExpect(jsonPath("$.items[0].totalBalance").value(6000.00));

        mvc.perform(get("/api/customers/" + customerId + "/accounts"))
                .andExpect(jsonPath("$[0].accountId").value("ACC1000001"));
    }
}
