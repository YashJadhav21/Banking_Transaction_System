package com.banking.txn.api;

import com.banking.txn.IntegrationTest;
import com.banking.txn.domain.TransactionRequest;
import com.banking.txn.service.TransactionService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.matchesPattern;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Customer management, account opening, status changes and statements. */
@WithMockUser(username = "supervisor", roles = "SUPERVISOR")
class CustomerAndAccountApiTest extends IntegrationTest {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private TransactionService transactions;

    // ---- Customers ------------------------------------------------------------

    @Test
    void createsCustomerAndRefusesSameEmailInAnyLetterCase() throws Exception {
        postJson("/api/customers", """
                { "fullName": "Kiran Rao", "email": "kiran.rao@example.com", "phone": "+91-9876543210" }
                """)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.customerId").isNumber())
                .andExpect(jsonPath("$.fullName").value("Kiran Rao"));

        postJson("/api/customers", """
                { "fullName": "Someone Else", "email": "KIRAN.RAO@example.com" }
                """)
                .andExpect(status().isConflict());
    }

    @Test
    void invalidCustomerIsRejectedWith400() throws Exception {
        postJson("/api/customers", """
                { "fullName": " ", "email": "not-an-email" }
                """)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors", hasSize(2)));
    }

    @Test
    void customerProfileShowsAllAccountsAndTotals() throws Exception {
        long customerId = newCustomer("Meera Nair", "meera@example.com");
        openAccount(customerId, "SAVINGS", "1500.00");
        openAccount(customerId, "CURRENT", null);

        mvc.perform(get("/api/customers/" + customerId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.customer.fullName").value("Meera Nair"))
                .andExpect(jsonPath("$.accounts", hasSize(2)))
                .andExpect(jsonPath("$.activeAccounts").value(2))
                .andExpect(jsonPath("$.totalBalance").value(1500.00));

        mvc.perform(get("/api/customers/999999")).andExpect(status().isNotFound());
    }

    // ---- Opening accounts -------------------------------------------------------

    @Test
    void openingDepositGoesThroughTheTransactionEngine() throws Exception {
        long customerId = newCustomer("Arjun Das", "arjun@example.com");

        String accountId = openAccount(customerId, "SAVINGS", "2500.00");

        assertThat(accountId).matches("ACC\\d{6}");
        assertThat(balanceOf(accountId)).isEqualByComparingTo("2500.00");
        // The deposit is a normal, audited transaction with a predictable id.
        assertThat(count("SELECT count(*) FROM transaction WHERE transaction_id = ? AND status = 'SUCCESS'",
                "OPEN-" + accountId)).isEqualTo(1);
        assertThat(count("SELECT count(*) FROM transaction_audit WHERE transaction_id = ?", "OPEN-" + accountId))
                .isEqualTo(1);
    }

    @Test
    void openingForUnknownCustomerIs404() throws Exception {
        postJson("/api/accounts", """
                { "customerId": 999999, "accountType": "SAVINGS" }
                """)
                .andExpect(status().isNotFound());
    }

    // ---- Status changes ---------------------------------------------------------

    @Test
    void frozenAccountRejectsTransactionsAndChangeIsAudited() throws Exception {
        createAccount("ACC1000001", "500.00");

        changeStatus("ACC1000001", "INACTIVE", "Suspicious activity reported").andExpect(status().isOk());

        var result = transactions.process(TransactionRequest.deposit("TXN-1", "ACC1000001", new BigDecimal("10")));
        assertThat(result.errorCategory().name()).isEqualTo("ACCOUNT_INACTIVE");
        assertThat(count("SELECT count(*) FROM account_status_history WHERE account_id = 'ACC1000001' "
                + "AND old_status = 'ACTIVE' AND new_status = 'INACTIVE' AND changed_by = 'supervisor'")).isEqualTo(1);
    }

    @Test
    void accountWithMoneyCannotBeClosed() throws Exception {
        createAccount("ACC1000001", "500.00");

        changeStatus("ACC1000001", "CLOSED", "Customer request")
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.detail", matchesPattern(".*balance must be zero.*")));
        assertThat(count("SELECT count(*) FROM account_status_history")).isZero();
    }

    @Test
    void closedAccountCannotBeReopened() throws Exception {
        createAccount("ACC1000001", "0.00");
        changeStatus("ACC1000001", "CLOSED", "Customer request").andExpect(status().isOk());

        changeStatus("ACC1000001", "ACTIVE", "Reopen")
                .andExpect(status().isUnprocessableEntity());
    }

    @Test
    void statusChangeNeedsAReason() throws Exception {
        createAccount("ACC1000001", "0.00");
        changeStatus("ACC1000001", "INACTIVE", "  ").andExpect(status().isBadRequest());
    }

    // ---- Statements -------------------------------------------------------------

    @Test
    void statementShowsOpeningRunningAndClosingBalance() throws Exception {
        createAccount("ACC1000001", "1000.00");
        createAccount("ACC1000002", "1000.00");
        transactions.process(TransactionRequest.deposit("TXN-A", "ACC1000001", new BigDecimal("500")));
        transactions.process(TransactionRequest.transfer("TXN-B", "ACC1000001", "ACC1000002", new BigDecimal("200")));
        transactions.process(TransactionRequest.withdrawal("TXN-C", "ACC1000001", new BigDecimal("99999"))); // rejected
        String today = LocalDate.now().toString();

        mvc.perform(get("/api/accounts/ACC1000001/statement").param("from", today).param("to", today))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.openingBalance").value(1000.00))
                .andExpect(jsonPath("$.lines", hasSize(2)))              // the rejected withdrawal is not an entry
                .andExpect(jsonPath("$.lines[0].credit").value(500.00))
                .andExpect(jsonPath("$.lines[0].balance").value(1500.00))
                .andExpect(jsonPath("$.lines[1].debit").value(200.00))
                .andExpect(jsonPath("$.lines[1].description").value("Transfer to ACC1000002"))
                .andExpect(jsonPath("$.lines[1].balance").value(1300.00))
                .andExpect(jsonPath("$.totalCredits").value(500.00))
                .andExpect(jsonPath("$.totalDebits").value(200.00))
                .andExpect(jsonPath("$.closingBalance").value(1300.00));

        // A period that ends before today: today's movements are undone for the opening balance.
        String yesterday = LocalDate.now().minusDays(1).toString();
        mvc.perform(get("/api/accounts/ACC1000001/statement").param("from", yesterday).param("to", yesterday))
                .andExpect(jsonPath("$.openingBalance").value(1000.00))
                .andExpect(jsonPath("$.lines", hasSize(0)))
                .andExpect(jsonPath("$.closingBalance").value(1000.00));
    }

    @Test
    void statementWithReversedDatesIs422() throws Exception {
        createAccount("ACC1000001", "0.00");
        mvc.perform(get("/api/accounts/ACC1000001/statement").param("from", "2026-02-01").param("to", "2026-01-01"))
                .andExpect(status().isUnprocessableEntity());
    }

    // ---- Exceptions desk and dashboard -------------------------------------------

    @Test
    void exceptionsFilterReturnsOnlyRejectedAndFailed() throws Exception {
        createAccount("ACC1000001", "100.00");
        transactions.process(TransactionRequest.deposit("TXN-OK", "ACC1000001", new BigDecimal("10")));
        transactions.process(TransactionRequest.withdrawal("TXN-NO", "ACC1000001", new BigDecimal("5000")));
        transactions.process(TransactionRequest.deposit("TXN-BAD", "ACC1000001", new BigDecimal("-1")));

        mvc.perform(get("/api/transactions").param("exceptionsOnly", "true"))
                .andExpect(jsonPath("$.total").value(2));
        mvc.perform(get("/api/transactions").param("exceptionsOnly", "true").param("category", "INSUFFICIENT_BALANCE"))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].transactionId").value("TXN-NO"));
        mvc.perform(get("/api/transactions").param("account", "ACC1000001").param("from", LocalDate.now().toString()))
                .andExpect(jsonPath("$.total").value(3));
    }

    @Test
    void dashboardActivityCoversEveryDayIncludingEmptyOnes() throws Exception {
        createAccount("ACC1000001", "100.00");
        transactions.process(TransactionRequest.deposit("TXN-1", "ACC1000001", new BigDecimal("10")));

        mvc.perform(get("/api/reports/daily-activity").param("days", "7"))
                .andExpect(jsonPath("$", hasSize(7)))
                .andExpect(jsonPath("$[0].transactions").value(0))
                .andExpect(jsonPath("$[6].day").value(LocalDate.now().toString()))
                .andExpect(jsonPath("$[6].succeeded").value(1));
        mvc.perform(get("/api/reports/overview"))
                .andExpect(jsonPath("$.transactionsToday").value(1))
                .andExpect(jsonPath("$.amountToday").value(10.00));
    }

    // ---- helpers ----------------------------------------------------------------

    private ResultActions postJson(String url, String body) throws Exception {
        return mvc.perform(post(url).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private ResultActions changeStatus(String accountId, String status, String reason) throws Exception {
        return mvc.perform(put("/api/accounts/" + accountId + "/status").contentType(MediaType.APPLICATION_JSON)
                .content("{ \"status\": \"" + status + "\", \"reason\": \"" + reason + "\" }"));
    }

    private long newCustomer(String name, String email) throws Exception {
        String json = postJson("/api/customers", "{ \"fullName\": \"" + name + "\", \"email\": \"" + email + "\" }")
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return Long.parseLong(json.replaceAll(".*\"customerId\":(\\d+).*", "$1"));
    }

    private String openAccount(long customerId, String type, String deposit) throws Exception {
        String body = "{ \"customerId\": " + customerId + ", \"accountType\": \"" + type + "\""
                + (deposit == null ? "" : ", \"initialDeposit\": " + deposit) + " }";
        String json = postJson("/api/accounts", body).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return json.replaceAll(".*\"accountId\":\"(ACC\\d+)\".*", "$1");
    }
}
