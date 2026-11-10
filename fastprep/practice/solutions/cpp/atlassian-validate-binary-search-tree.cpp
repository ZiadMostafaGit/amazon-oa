// Iterative in-order traversal: a valid BST yields strictly increasing values. O(n).
bool isValidBST(TreeNode* root) {
    vector<TreeNode*> stack;
    TreeNode* node = root;
    bool havePrev = false;
    long long prev = 0;
    while (!stack.empty() || node) {
        while (node) { stack.push_back(node); node = node->left; }
        node = stack.back();
        stack.pop_back();
        if (havePrev && node->val <= prev) return false;
        prev = node->val;
        havePrev = true;
        node = node->right;
    }
    return true;
}
