// Walk down while both targets lie on the same side; the first split point is the LCA. O(h).
int lcaBstValue(TreeNode* root, int p, int q) {
    int lo = min(p, q), hi = max(p, q);
    for (TreeNode* node = root; node;) {
        if (hi < node->val) node = node->left;
        else if (lo > node->val) node = node->right;
        else return node->val;
    }
    return -1;
}
