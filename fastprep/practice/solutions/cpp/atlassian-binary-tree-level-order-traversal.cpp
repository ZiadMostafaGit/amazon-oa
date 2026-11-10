// BFS one level at a time, collecting each level's values. O(n).
vector<vector<int>> levelOrder(TreeNode* root) {
    vector<vector<int>> res;
    if (!root) return res;
    vector<TreeNode*> level{root};
    while (!level.empty()) {
        vector<int> vals;
        vector<TreeNode*> nxt;
        for (TreeNode* node : level) {
            vals.push_back(node->val);
            if (node->left) nxt.push_back(node->left);
            if (node->right) nxt.push_back(node->right);
        }
        res.push_back(vals);
        level = move(nxt);
    }
    return res;
}
