package com.banking.txn.simulation;

import com.banking.txn.domain.TransactionRequest;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;

/**
 * Builds the list of requests for one simulation run.
 *
 * It uses a seeded {@link Random}, so the same seed always produces exactly the same
 * workload. That lets us run the identical 50,000 requests with 1, 5, 10 and 20
 * workers and compare the results fairly.
 *
 * Mix (roughly): 30% deposits, 30% withdrawals, 40% transfers, plus some bad requests
 * so that every outcome shows up in the results and reports:
 * <ul>
 *   <li>2% repeat an earlier request with the same id (duplicates)</li>
 *   <li>1% have a negative amount (INVALID_TRANSACTION)</li>
 *   <li>1% use an account that does not exist (ACCOUNT_NOT_FOUND)</li>
 *   <li>inactive accounts (every 50th) and large withdrawals cause the other rejections naturally</li>
 * </ul>
 * 20% of account picks are one of 10 "hot" accounts (like a busy merchant account),
 * so threads really compete for the same row locks.
 */
public final class WorkloadGenerator {

    static final int HOT_ACCOUNTS = 10;
    static final String UNKNOWN_ACCOUNT = "ACC8999999";

    private WorkloadGenerator() {
    }

    public static List<TransactionRequest> generate(int count, int accountCount, long seed) {
        Random random = new Random(seed);
        List<TransactionRequest> requests = new ArrayList<>(count);

        for (int i = 1; i <= count; i++) {
            int roll = random.nextInt(100);

            // 2%: send an earlier request again, unchanged. It must not move money a second time.
            if (roll < 2 && !requests.isEmpty()) {
                requests.add(requests.get(random.nextInt(requests.size())));
                continue;
            }

            String id = "SIM-" + seed + "-" + i;
            BigDecimal amount = randomAmount(random);
            String account = pickAccount(random, accountCount);

            if (roll == 2) {
                amount = amount.negate();            // 1%: invalid amount
            } else if (roll == 3) {
                account = UNKNOWN_ACCOUNT;           // 1%: account does not exist
            }

            int type = random.nextInt(100);
            if (type < 30) {
                requests.add(TransactionRequest.deposit(id, account, amount));
            } else if (type < 60) {
                requests.add(TransactionRequest.withdrawal(id, account, amount));
            } else {
                String destination = pickAccount(random, accountCount);
                while (destination.equals(account)) {
                    destination = pickAccount(random, accountCount);
                }
                requests.add(TransactionRequest.transfer(id, account, destination, amount));
            }
        }
        return requests;
    }

    /** ₹100.00 to ₹20,000.00, always with 2 decimals. */
    private static BigDecimal randomAmount(Random random) {
        long paise = 10_000 + random.nextInt(1_990_001);
        return BigDecimal.valueOf(paise, 2);
    }

    /** 20% of the time one of the hot accounts, otherwise any account. */
    private static String pickAccount(Random random, int accountCount) {
        int number = random.nextInt(100) < 20
                ? 1 + random.nextInt(HOT_ACCOUNTS)
                : 1 + random.nextInt(accountCount);
        return SimulationRepository.accountId(number);
    }
}
