// BST iterator: a stack holding the left spine of what is still unvisited. O(1) amortized per next, O(h) space.
class BSTIterator {
    vector<TreeNode*> stack;
    void pushLeft(TreeNode* node) {
        for (; node; node = node->left) stack.push_back(node);
    }
public:
    explicit BSTIterator(TreeNode* root) { pushLeft(root); }
    bool hasNext() const { return !stack.empty(); }
    int next() {
        TreeNode* node = stack.back();
        stack.pop_back();
        pushLeft(node->right);
        return node->val;
    }
};

vector<string> runBSTIterator(TreeNode* root, vector<string>& operations) {
    BSTIterator it(root);
    vector<string> out;
    for (auto& op : operations) {
        if (op == "next") out.push_back(to_string(it.next()));
        else if (op == "hasNext") out.push_back(it.hasNext() ? "true" : "false");
    }
    return out;
}
