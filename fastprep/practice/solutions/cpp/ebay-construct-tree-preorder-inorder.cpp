// The next preorder value roots the current inorder range; its inorder index splits it. Value -> index map: O(n).
TreeNode* buildTree(vector<int>& preorder, vector<int>& inorder) {
    unordered_map<int, int> pos;
    for (int i = 0; i < (int)inorder.size(); i++) pos[inorder[i]] = i;
    int nxt = 0;
    function<TreeNode*(int, int)> build = [&](int lo, int hi) -> TreeNode* {
        if (lo > hi) return nullptr;
        int val = preorder[nxt++];
        TreeNode* node = new TreeNode(val);
        int mid = pos[val];
        node->left = build(lo, mid - 1);
        node->right = build(mid + 1, hi);
        return node;
    };
    return build(0, (int)inorder.size() - 1);
}
