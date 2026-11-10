// best[i] = min(best[i-1] + |h[i]-h[i-1]|, best[i-2] + |h[i]-h[i-2]|), kept in two rolling variables. O(n).
long long frogJump(vector<int>& heights) {
    int n = heights.size();
    long long prev2 = 0, prev1 = 0;  // best for stones i-2 and i-1
    for (int i = 1; i < n; i++) {
        long long cur = prev1 + llabs((long long)heights[i] - heights[i - 1]);
        if (i >= 2) cur = min(cur, prev2 + llabs((long long)heights[i] - heights[i - 2]));
        prev2 = prev1;
        prev1 = cur;
    }
    return prev1;
}
