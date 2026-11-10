// Kadane's algorithm over a non-empty array: restart the running sum when it goes negative. O(n).
long long maxSubarraySum(vector<int>& nums) {
    long long best = nums[0], cur = nums[0];
    for (size_t i = 1; i < nums.size(); i++) {
        cur = cur < 0 ? nums[i] : cur + nums[i];
        best = max(best, cur);
    }
    return best;
}
