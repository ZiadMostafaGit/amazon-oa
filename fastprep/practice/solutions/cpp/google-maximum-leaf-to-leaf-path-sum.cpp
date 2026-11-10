// Post-order: down[v] = best path from v to a real leaf; a node with two children joins its two best downward paths. O(n).
long long maxLeafToLeafPathSum(TreeNode* root) {
    long long best = LLONG_MIN;
    unordered_map<TreeNode*, long long> down;
    vector<pair<TreeNode*, bool>> stack{{root, false}};
    while (!stack.empty()) {
        auto [node, done] = stack.back();
        stack.pop_back();
        if (!done) {
            stack.push_back({node, true});
            if (node->left) stack.push_back({node->left, false});
            if (node->right) stack.push_back({node->right, false});
            continue;
        }
        TreeNode *l = node->left, *r = node->right;
        if (!l && !r) down[node] = node->val;
        else if (!l) down[node] = node->val + down[r];
        else if (!r) down[node] = node->val + down[l];
        else {
            best = max(best, down[l] + down[r] + node->val);
            down[node] = node->val + max(down[l], down[r]);
        }
    }
    return best;
}
