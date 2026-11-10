// Bottom-up unbounded-knapsack DP: dp[a] = 1 + min over coins of dp[a - c]. O(amount * coins).
int coinChange(vector<int>& coins, int amount) {
    const int INF = INT_MAX;
    vector<int> dp(amount + 1, INF);
    dp[0] = 0;
    for (int a = 1; a <= amount; a++) {
        int best = INF;
        for (int c : coins)
            if (c <= a && dp[a - c] != INF)
                best = min(best, dp[a - c] + 1);
        dp[a] = best;
    }
    return dp[amount] == INF ? -1 : dp[amount];
}
