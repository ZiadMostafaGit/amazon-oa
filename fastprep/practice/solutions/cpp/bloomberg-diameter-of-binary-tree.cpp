// Post-order heights; the longest path through a node is left height + right height. Iterative to survive deep chains. O(n).
int diameterOfBinaryTree(TreeNode* root) {
    if (!root) return 0;
    unordered_map<TreeNode*, int> height{{nullptr, 0}};
    int best = 0;
    vector<pair<TreeNode*, bool>> stack{{root, false}};
    while (!stack.empty()) {
        auto [node, done] = stack.back();
        stack.pop_back();
        if (done) {
            int l = height[node->left], r = height[node->right];
            best = max(best, l + r);
            height[node] = 1 + max(l, r);
        } else {
            stack.push_back({node, true});
            if (node->left) stack.push_back({node->left, false});
            if (node->right) stack.push_back({node->right, false});
        }
    }
    return best;
}
