// Interval DP: dp[i][j] = longest palindromic subsequence of s[i..j], with i going down and one row kept. O(n^2).
int longestPalindromeSubseq(string& s) {
    int n = s.size();
    if (n == 0) return 0;
    vector<int> dp(n, 0);  // row i+1
    for (int i = n - 1; i >= 0; i--) {
        vector<int> row(n, 0);
        row[i] = 1;
        for (int j = i + 1; j < n; j++)
            row[j] = s[i] == s[j] ? dp[j - 1] + 2 : max(dp[j], row[j - 1]);
        dp = move(row);
    }
    return dp[n - 1];
}
