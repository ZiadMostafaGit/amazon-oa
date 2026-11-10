// Monotonic stack builds the BST from preorder in O(n); then serialize in preorder with '#' for empty links.
string reconstructBST(vector<int>& preorder) {
    if (preorder.empty()) return "#";
    TreeNode* root = new TreeNode(preorder[0]);
    vector<TreeNode*> stack{root};
    for (size_t i = 1; i < preorder.size(); i++) {
        int v = preorder[i];
        TreeNode* node = new TreeNode(v);
        TreeNode* parent = nullptr;
        while (!stack.empty() && stack.back()->val < v) { parent = stack.back(); stack.pop_back(); }
        if (parent) parent->right = node;
        else stack.back()->left = node;
        stack.push_back(node);
    }

    string out;
    vector<TreeNode*> work{root};
    while (!work.empty()) {
        TreeNode* cur = work.back();
        work.pop_back();
        if (!out.empty()) out += ',';
        if (!cur) { out += '#'; continue; }
        out += to_string(cur->val);
        work.push_back(cur->right);
        work.push_back(cur->left);
    }
    return out;
}
