// Monotonic stack scanned from the right: pop everything <= the current value; the top is its answer. O(n).
vector<int> nextGreaterToRight(vector<int>& nums) {
    int n = nums.size();
    vector<int> res(n, -1), stack;   // stack values strictly decrease bottom to top
    for (int i = n - 1; i >= 0; i--) {
        while (!stack.empty() && stack.back() <= nums[i]) stack.pop_back();
        if (!stack.empty()) res[i] = stack.back();
        stack.push_back(nums[i]);
    }
    return res;
}
