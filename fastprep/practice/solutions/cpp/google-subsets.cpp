// A bitmask is a set: for mask in 0..2^n-1, bit i set means nums[i] is in the subset. O(n * 2^n).
vector<vector<int>> subsets(vector<int>& nums) {
    int n = nums.size();
    vector<vector<int>> out;
    for (int mask = 0; mask < (1 << n); mask++) {
        vector<int> cur;
        for (int i = 0; i < n; i++)
            if (mask >> i & 1) cur.push_back(nums[i]);
        out.push_back(cur);
    }
    return out;
}
