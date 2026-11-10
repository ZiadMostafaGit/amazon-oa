// Build a parent map with an iterative traversal, mark p's ancestors, then climb from q to the first marked node. O(n).
int lowestCommonAncestorValue(TreeNode* root, int p, int q) {
    if (!root) return 0;
    unordered_map<TreeNode*, TreeNode*> parent{{root, nullptr}};
    TreeNode *nodeP = nullptr, *nodeQ = nullptr;
    vector<TreeNode*> stack{root};
    while (!stack.empty()) {
        TreeNode* node = stack.back();
        stack.pop_back();
        if (node->val == p) nodeP = node;
        if (node->val == q) nodeQ = node;
        for (TreeNode* child : {node->right, node->left})
            if (child) { parent[child] = node; stack.push_back(child); }
    }
    if (!nodeP || !nodeQ) return root->val;

    unordered_set<TreeNode*> ancestors;
    for (TreeNode* cur = nodeP; cur; cur = parent[cur]) ancestors.insert(cur);
    for (TreeNode* cur = nodeQ; cur; cur = parent[cur])
        if (ancestors.count(cur)) return cur->val;
    return root->val;
}
