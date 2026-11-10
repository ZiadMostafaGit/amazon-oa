// Iterative DFS with an explicit stack of (node, depth). O(n).
int maximumDepth(TreeNode* root) {
    if (!root) return 0;
    int best = 0;
    vector<pair<TreeNode*, int>> stack{{root, 1}};
    while (!stack.empty()) {
        auto [node, d] = stack.back();
        stack.pop_back();
        best = max(best, d);
        if (node->left) stack.push_back({node->left, d + 1});
        if (node->right) stack.push_back({node->right, d + 1});
    }
    return best;
}
