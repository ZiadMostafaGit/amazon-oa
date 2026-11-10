// Monotonic decreasing deque of indices: the front is always the current window's maximum. O(n).
vector<int> maxSlidingWindow(vector<int>& nums, int k) {
    int n = nums.size();
    if (n == 0 || k <= 0) return {};
    k = min(k, n);
    deque<int> dq;
    vector<int> out;
    for (int i = 0; i < n; i++) {
        while (!dq.empty() && nums[dq.back()] <= nums[i]) dq.pop_back();
        dq.push_back(i);
        if (dq.front() <= i - k) dq.pop_front();
        if (i >= k - 1) out.push_back(nums[dq.front()]);
    }
    return out;
}
