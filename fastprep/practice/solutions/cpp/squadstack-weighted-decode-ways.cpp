// Linear DP over prefixes: dp[i] = cheapest decoding of digits[0..i) ending in a 1- or 2-digit letter. O(n).
long long minDecodingCost(string& digits, vector<int>& letterCosts) {
    int n = digits.size();
    const long long INF = LLONG_MAX;
    vector<long long> dp(n + 1, INF);
    dp[0] = 0;
    for (int i = 1; i <= n; i++) {
        int one = digits[i - 1] - '0';
        if (one >= 1 && dp[i - 1] < INF)
            dp[i] = min(dp[i], dp[i - 1] + letterCosts[one - 1]);
        if (i >= 2 && digits[i - 2] != '0') {
            int two = (digits[i - 2] - '0') * 10 + one;
            if (two >= 1 && two <= 26 && dp[i - 2] < INF)
                dp[i] = min(dp[i], dp[i - 2] + letterCosts[two - 1]);
        }
    }
    return dp[n] == INF ? -1 : dp[n];
}
