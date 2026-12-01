package com.banking.txn.api;

import com.banking.txn.report.ReportRepository;
import com.banking.txn.report.Reports.BusyAccount;
import com.banking.txn.report.Reports.ChannelActivity;
import com.banking.txn.report.Reports.DayActivity;
import com.banking.txn.report.Reports.DailyAmount;
import com.banking.txn.report.Reports.FailureGroup;
import com.banking.txn.report.Reports.HistoryLine;
import com.banking.txn.report.Reports.Overview;
import com.banking.txn.report.Reports.TopAccount;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/** The five assignment reports plus the overview numbers, as JSON for the dashboard. */
@RestController
@RequestMapping("/api/reports")
public class ReportController {

    private final ReportRepository reports;

    public ReportController(ReportRepository reports) {
        this.reports = reports;
    }

    @GetMapping("/overview")
    public Overview overview() {
        return reports.overview();
    }

    /** Dashboard chart: activity per day for the last `days` days (default 30). */
    @GetMapping("/daily-activity")
    public List<DayActivity> dailyActivity(@RequestParam(defaultValue = "30") @Min(1) @Max(366) int days) {
        return reports.dailyActivity(days);
    }

    /** Dashboard chart: transactions per channel for the last `days` days (default 30). */
    @GetMapping("/channels")
    public List<ChannelActivity> channels(@RequestParam(defaultValue = "30") @Min(1) @Max(366) int days) {
        return reports.channelActivity(days);
    }

    /** Report 1. */
    @GetMapping("/top-accounts")
    public List<TopAccount> topAccounts(@RequestParam(defaultValue = "10") @Min(1) @Max(100) int limit) {
        return reports.topAccountsByVolume(limit);
    }

    /** Report 2. */
    @GetMapping("/failures")
    public List<FailureGroup> failures() {
        return reports.failuresByReason();
    }

    /** Report 3. Dates are inclusive (yyyy-MM-dd). Default: the last 30 days, including today. */
    @GetMapping("/daily-amounts")
    public List<DailyAmount> dailyAmounts(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        LocalDate lastDay = to == null ? LocalDate.now() : to;
        LocalDate firstDay = from == null ? lastDay.minusDays(29) : from;
        return reports.dailyAmountByType(firstDay, lastDay.plusDays(1)); // query's upper bound is exclusive
    }

    /** Report 4. */
    @GetMapping("/busy-accounts")
    public List<BusyAccount> busyAccounts(@RequestParam(defaultValue = "100") @Min(0) int minTransactions) {
        return reports.accountsWithMoreThan(minTransactions);
    }

    /** Report 5: the customer's latest transactions across all their accounts. */
    @GetMapping("/customers/{customerId}/history")
    public List<HistoryLine> customerHistory(@PathVariable long customerId,
                                             @RequestParam(defaultValue = "100") @Min(1) @Max(1000) int limit) {
        return reports.customerHistory(customerId, limit);
    }
}
