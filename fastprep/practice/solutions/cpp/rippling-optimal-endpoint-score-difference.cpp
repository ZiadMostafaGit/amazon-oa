// Interval game DP: d[i][j] = max(nums[i] - d[i+1][j], nums[j] - d[i][j-1]), stored in one array by length. O(n^2).
int maximumScoreDifference(vector<int>& nums) {
    int n = nums.size();
    vector<long long> d(nums.begin(), nums.end());  // length-1 intervals
    for (int len = 2; len <= n; len++)
        for (int i = 0; i + len - 1 < n; i++) {
            int j = i + len - 1;
            // d[i] holds interval i..j-1, d[i+1] holds i+1..j
            d[i] = max(nums[i] - d[i + 1], nums[j] - d[i]);
        }
    return d[0];
}
