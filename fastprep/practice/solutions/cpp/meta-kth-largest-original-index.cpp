// Sort the indices, not the values: key (-nums[i], i) gives the rank order and keeps each original position. O(n log n).
int kthLargestIndex(vector<int>& nums, int k) {
    vector<int> order(nums.size());
    iota(order.begin(), order.end(), 0);
    sort(order.begin(), order.end(), [&](int i, int j) {
        if (nums[i] != nums[j]) return nums[i] > nums[j];
        return i < j;
    });
    int n = order.size();
    return order[((k - 1) % n + n) % n];  // k is 1-based; out-of-range k wraps like a Python index
}
