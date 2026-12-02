package com.banking.txn.api;

import com.banking.txn.IntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Login and role rules, using the real staff users from application.yml. */
class SecurityTest extends IntegrationTest {

    private static final String STATUS_CHANGE = """
            { "status": "INACTIVE", "reason": "Customer request" }
            """;

    @Autowired
    private MockMvc mvc;

    @BeforeEach
    void createAccount() {
        createAccount("ACC1000001", "100.00");
    }

    @Test
    void apiRequiresLoginButDoesNotTriggerTheBrowserLoginBox() throws Exception {
        mvc.perform(get("/api/accounts/ACC1000001"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().doesNotExist("WWW-Authenticate"));
    }

    @Test
    void wrongPasswordIsRejected() throws Exception {
        mvc.perform(get("/api/auth/me").with(httpBasic("teller", "wrong")))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void validLoginReturnsTheStaffMember() throws Exception {
        mvc.perform(get("/api/auth/me").with(httpBasic("teller", "Teller@123")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.displayName").value("Asha Verma"))
                .andExpect(jsonPath("$.role").value("TELLER"));
    }

    @Test
    void healthAndApiDocsArePublic() throws Exception {
        mvc.perform(get("/actuator/health")).andExpect(status().isOk());
        mvc.perform(get("/v3/api-docs")).andExpect(status().isOk());
    }

    @Test
    void tellerCannotChangeAccountStatus() throws Exception {
        mvc.perform(put("/api/accounts/ACC1000001/status").with(httpBasic("teller", "Teller@123"))
                        .contentType(MediaType.APPLICATION_JSON).content(STATUS_CHANGE))
                .andExpect(status().isForbidden());
    }

    @Test
    void supervisorChangesStatusAndIsRecordedAsTheAuthor() throws Exception {
        mvc.perform(put("/api/accounts/ACC1000001/status").with(httpBasic("supervisor", "Super@123"))
                        .contentType(MediaType.APPLICATION_JSON).content(STATUS_CHANGE))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("INACTIVE"));

        mvc.perform(get("/api/accounts/ACC1000001/status-history").with(httpBasic("teller", "Teller@123")))
                .andExpect(jsonPath("$[0].changedBy").value("supervisor"))
                .andExpect(jsonPath("$[0].reason").value("Customer request"));
    }

    @Test
    void onlySupervisorMayOpenTheFiveReports() throws Exception {
        String[] reports = {
                "/api/reports/top-accounts",
                "/api/reports/failures",
                "/api/reports/daily-amounts",
                "/api/reports/busy-accounts",
                "/api/reports/customers/1/history",
        };
        for (String report : reports) {
            mvc.perform(get(report).with(httpBasic("teller", "Teller@123")))
                    .andExpect(status().isForbidden());
            mvc.perform(get(report).with(httpBasic("supervisor", "Super@123")))
                    .andExpect(status().isOk());
        }
    }

    @Test
    void tellerStillSeesTheDashboardFigures() throws Exception {
        String[] dashboard = {"/api/reports/overview", "/api/reports/daily-activity", "/api/reports/channels"};
        for (String endpoint : dashboard) {
            mvc.perform(get(endpoint).with(httpBasic("teller", "Teller@123")))
                    .andExpect(status().isOk());
        }
    }

    @Test
    void onlySupervisorMayRunTheSimulator() throws Exception {
        mvc.perform(get("/api/simulations/latest").with(httpBasic("teller", "Teller@123")))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/simulations/latest").with(httpBasic("supervisor", "Super@123")))
                .andExpect(status().isOk());
    }
}
