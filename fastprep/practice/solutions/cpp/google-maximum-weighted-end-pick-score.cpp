// After step i with l picks from the left the right end is fixed, so DP over (step, left picks), backwards. O(m^2).
long long maximumWeightedEndScore(vector<int>& nums, vector<int>& multipliers) {
    int n = nums.size(), m = multipliers.size();
    vector<long long> dp(m + 1, 0);  // dp[l] = best score from step i on, given l left picks so far
    for (int i = m - 1; i >= 0; i--) {
        long long mul = multipliers[i];
        vector<long long> next(i + 1);
        for (int l = 0; l <= i; l++) {
            int r = n - 1 - (i - l);
            next[l] = max(mul * nums[l] + dp[l + 1], mul * nums[r] + dp[l]);
        }
        dp = move(next);
    }
    return dp[0];
}
