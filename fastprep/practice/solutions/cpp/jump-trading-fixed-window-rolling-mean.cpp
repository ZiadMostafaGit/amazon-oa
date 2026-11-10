// Rolling window sum: add the entering value, drop the leaving one, divide by the window size. O(n).
vector<double> fixedWindowRollingMean(vector<int>& nums, int windowSize) {
    int k = windowSize, n = nums.size();
    long long s = 0;
    for (int i = 0; i < min(k, n); i++) s += nums[i];
    vector<double> out{(double)s / k};
    for (int i = k; i < n; i++) {
        s += nums[i] - nums[i - k];
        out.push_back((double)s / k);
    }
    return out;
}
