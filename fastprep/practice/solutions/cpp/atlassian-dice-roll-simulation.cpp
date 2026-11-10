// DP on (last face, run length); a running total folds in every "switch to a new face" transition. O(n * sum(rollMax)).
int dieSimulator(int n, vector<int>& rollMax) {
    const long long MOD = 1000000007;
    // dp[j][c] = sequences ending with face j repeated c+1 times
    vector<vector<long long>> dp(6);
    for (int j = 0; j < 6; j++) {
        dp[j].assign(rollMax[j], 0);
        dp[j][0] = 1;
    }
    long long total = 6;
    for (int step = 0; step < n - 1; step++) {
        vector<vector<long long>> ndp(6);
        long long ntotal = 0;
        for (int j = 0; j < 6; j++) {
            long long ends = 0;
            for (long long x : dp[j]) ends = (ends + x) % MOD;
            ndp[j].assign(rollMax[j], 0);
            ndp[j][0] = ((total - ends) % MOD + MOD) % MOD;
            for (int c = 1; c < rollMax[j]; c++) ndp[j][c] = dp[j][c - 1];
            for (long long x : ndp[j]) ntotal = (ntotal + x) % MOD;
        }
        dp = ndp;
        total = ntotal;
    }
    return total % MOD;
}
