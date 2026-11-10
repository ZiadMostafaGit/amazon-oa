// Level-order BFS: the last node of each level is the one seen from the right. O(n).
vector<int> rightSideView(TreeNode* root) {
    vector<int> out;
    if (!root) return out;
    queue<TreeNode*> q;
    q.push(root);
    while (!q.empty()) {
        TreeNode* node = nullptr;
        for (int i = q.size(); i > 0; i--) {
            node = q.front();
            q.pop();
            if (node->left) q.push(node->left);
            if (node->right) q.push(node->right);
        }
        out.push_back(node->val);
    }
    return out;
}
