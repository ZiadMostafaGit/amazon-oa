// Iterative DFS carrying the running sum down to each leaf. O(n).
bool hasPathSum(TreeNode* root, int targetSum) {
    if (!root) return false;
    vector<pair<TreeNode*, long long>> stack{{root, root->val}};
    while (!stack.empty()) {
        auto [node, total] = stack.back();
        stack.pop_back();
        if (!node->left && !node->right) {
            if (total == targetSum) return true;
            continue;
        }
        if (node->left) stack.push_back({node->left, total + node->left->val});
        if (node->right) stack.push_back({node->right, total + node->right->val});
    }
    return false;
}
