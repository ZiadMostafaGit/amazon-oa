// Interval DP on the score difference: dp[i][j] = best (current player - opponent) on coins[i..j]. O(n^2).
bool firstPlayerWins(vector<int>& coins) {
    int n = coins.size();
    vector<vector<long long>> dp(n, vector<long long>(n, 0));
    for (int i = 0; i < n; i++) dp[i][i] = coins[i];
    for (int len = 2; len <= n; len++)
        for (int i = 0; i + len - 1 < n; i++) {
            int j = i + len - 1;
            dp[i][j] = max(coins[i] - dp[i + 1][j], coins[j] - dp[i][j - 1]);
        }
    return dp[0][n - 1] >= 0;
}
