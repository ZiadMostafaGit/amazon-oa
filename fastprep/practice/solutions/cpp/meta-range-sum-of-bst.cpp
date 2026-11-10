// DFS pruned by BST order: below low only the right side can help, above high only the left. O(n) worst case.
int rangeSumBST(TreeNode* root, int low, int high) {
    long long total = 0;
    vector<TreeNode*> stack{root};
    while (!stack.empty()) {
        TreeNode* node = stack.back();
        stack.pop_back();
        if (!node) continue;
        if (node->val < low) stack.push_back(node->right);
        else if (node->val > high) stack.push_back(node->left);
        else {
            total += node->val;
            stack.push_back(node->left);
            stack.push_back(node->right);
        }
    }
    return (int)total;
}
