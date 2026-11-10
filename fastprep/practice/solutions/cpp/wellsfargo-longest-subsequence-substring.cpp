// DP over x: cur[j] = longest suffix of y[0..j) that is a subsequence of the x prefix so far; track the best seen. O(|x| * |y|).
int longestSubsequence(string& x, string& y) {
    int m = y.size();
    vector<int> prev(m + 1, 0), cur(m + 1, 0);
    int best = 0;
    for (char c : x) {
        cur[0] = 0;
        for (int j = 1; j <= m; j++) {
            if (y[j - 1] == c) cur[j] = max(prev[j - 1] + 1, prev[j]);
            else cur[j] = prev[j];
            best = max(best, cur[j]);
        }
        swap(prev, cur);
    }
    return best;
}
