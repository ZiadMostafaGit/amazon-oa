// Longest palindromic subsequence of word1 + word2, counted only when the outermost match pairs a char of word1 with
// a char of word2. Interval DP with one rolling row, O(n^2).
int maxPalindromeFromTwoWords(string& word1, string& word2) {
    string s = word1 + word2;
    int n = s.size(), a = word1.size();
    int best = 0;
    vector<int> dp(n, 0);  // row i+1: dp[j] = LPS of s[i+1..j]
    for (int i = n - 1; i >= 0; i--) {
        vector<int> row(n, 0);
        row[i] = 1;
        for (int j = i + 1; j < n; j++) {
            if (s[i] == s[j]) {
                row[j] = dp[j - 1] + 2;
                if (i < a && a <= j) best = max(best, row[j]);
            } else {
                row[j] = max(dp[j], row[j - 1]);
            }
        }
        dp = move(row);
    }
    return best;
}
