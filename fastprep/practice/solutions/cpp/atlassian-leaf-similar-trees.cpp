// Collect each tree's left-to-right leaf sequence with an iterative DFS and compare. O(n + m).
static vector<int> leavesOf(TreeNode* root) {
    vector<int> seq;
    if (!root) return seq;
    vector<TreeNode*> stack{root};
    while (!stack.empty()) {
        TreeNode* node = stack.back();
        stack.pop_back();
        if (!node->left && !node->right) {
            seq.push_back(node->val);
            continue;
        }
        if (node->right) stack.push_back(node->right);   // right first so left is visited first
        if (node->left) stack.push_back(node->left);
    }
    return seq;
}

bool leafSimilar(TreeNode* root1, TreeNode* root2) {
    return leavesOf(root1) == leavesOf(root2);
}
