// Descend the BST remembering the last left turn; if the target has a right subtree, its leftmost node wins. O(h).
int findInorderSuccessor(TreeNode* root, int targetValue) {
    TreeNode *successor = nullptr, *target = nullptr;
    for (TreeNode* node = root; node;) {
        if (targetValue < node->val) { successor = node; node = node->left; }
        else if (targetValue > node->val) node = node->right;
        else { target = node; break; }
    }
    if (target && target->right) {
        TreeNode* cur = target->right;
        while (cur->left) cur = cur->left;
        return cur->val;
    }
    return successor ? successor->val : -1;
}
