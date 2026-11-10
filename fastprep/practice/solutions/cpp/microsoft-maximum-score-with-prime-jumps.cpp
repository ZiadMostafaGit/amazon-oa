// Linear DP over cells: dp[i] = cell[i] + max(dp[i-1], dp[i-p]) for primes p ending in digit 3. O(n * #primes).
long long maximumScore(vector<int>& cell) {
    int n = cell.size();
    if (n == 0) return 0;
    int limit = n - 1;
    vector<int> jumps;
    if (limit >= 3) {
        vector<bool> sieve(limit + 1, true);
        sieve[0] = sieve[1] = false;
        for (long long i = 2; i * i <= limit; i++)
            if (sieve[i])
                for (long long j = i * i; j <= limit; j += i) sieve[j] = false;
        for (int p = 3; p <= limit; p++)
            if (sieve[p] && p % 10 == 3) jumps.push_back(p);
    }
    const long long NEG = LLONG_MIN;
    vector<long long> dp(n, NEG);
    dp[0] = cell[0];
    for (int i = 1; i < n; i++) {
        long long best = dp[i - 1];
        for (int p : jumps) {
            if (p > i) break;
            best = max(best, dp[i - p]);
        }
        if (best != NEG) dp[i] = best + cell[i];
    }
    return dp[n - 1] != NEG ? dp[n - 1] : 0;
}
