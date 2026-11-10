// Post-order: compute each subtree height once, bottom-up, failing as soon as two children differ by more than one. O(n).
bool isBalanced(TreeNode* root) {
    if (!root) return true;
    unordered_map<TreeNode*, int> height{{nullptr, 0}};
    vector<pair<TreeNode*, bool>> stack{{root, false}};
    while (!stack.empty()) {
        auto [node, done] = stack.back();
        stack.pop_back();
        if (done) {
            int l = height[node->left], r = height[node->right];
            if (abs(l - r) > 1) return false;
            height[node] = 1 + max(l, r);
        } else {
            stack.push_back({node, true});
            if (node->left) stack.push_back({node->left, false});
            if (node->right) stack.push_back({node->right, false});
        }
    }
    return true;
}
