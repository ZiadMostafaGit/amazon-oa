// Iterative in-order traversal, stopping at the k-th visited node. O(h + k).
int kthSmallest(TreeNode* root, int k) {
    vector<TreeNode*> stack;
    TreeNode* node = root;
    while (node || !stack.empty()) {
        while (node) { stack.push_back(node); node = node->left; }
        node = stack.back();
        stack.pop_back();
        if (--k == 0) return node->val;
        node = node->right;
    }
    return -1;
}
