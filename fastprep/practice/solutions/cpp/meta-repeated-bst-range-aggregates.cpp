// In-order traversal gives sorted keys; prefix sums plus two binary searches answer each range query. O(n + q log n).
vector<vector<double>> rangeAggregates(TreeNode* root, vector<vector<int>>& queries) {
    vector<int> keys;
    vector<TreeNode*> stack;
    TreeNode* node = root;
    while (!stack.empty() || node) {
        while (node) { stack.push_back(node); node = node->left; }
        node = stack.back();
        stack.pop_back();
        keys.push_back(node->val);
        node = node->right;
    }
    vector<long long> prefix(keys.size() + 1, 0);
    for (size_t i = 0; i < keys.size(); i++) prefix[i + 1] = prefix[i] + keys[i];

    vector<vector<double>> out;
    for (auto& q : queries) {
        int i = lower_bound(keys.begin(), keys.end(), q[0]) - keys.begin();
        int j = upper_bound(keys.begin(), keys.end(), q[1]) - keys.begin();
        int cnt = j - i;
        if (cnt <= 0) out.push_back({0.0, 0.0});
        else {
            long long s = prefix[j] - prefix[i];
            out.push_back({(double)s, (double)s / cnt});
        }
    }
    return out;
}
