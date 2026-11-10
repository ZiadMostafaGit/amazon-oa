// Prefix sums: pre[i] = sum of the first i values, so sum(l..r) = pre[r+1] - pre[l]. O(n + q).
vector<long long> rangeSums(vector<int>& nums, vector<vector<int>>& queries) {
    vector<long long> pre(nums.size() + 1, 0);
    for (size_t i = 0; i < nums.size(); i++) pre[i + 1] = pre[i] + nums[i];
    vector<long long> out;
    for (auto& q : queries) out.push_back(pre[q[1] + 1] - pre[q[0]]);
    return out;
}
