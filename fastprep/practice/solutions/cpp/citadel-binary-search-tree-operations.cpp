// Plain unbalanced BST: each op walks one root-to-node path; deleting a two-child node copies in its inorder successor. O(h) per op.
struct BstNode {
    int key;
    BstNode *left = nullptr, *right = nullptr;
    BstNode(int k) : key(k) {}
};

vector<int> bstOperations(vector<vector<int>>& operations) {
    BstNode* root = nullptr;
    vector<int> out;

    auto insert = [&](int key) {
        BstNode** slot = &root;                      // pointer to the link we may fill
        while (*slot) {
            if (key == (*slot)->key) return;
            slot = key < (*slot)->key ? &(*slot)->left : &(*slot)->right;
        }
        *slot = new BstNode(key);
    };

    auto search = [&](int key) {
        for (BstNode* cur = root; cur; cur = key < cur->key ? cur->left : cur->right)
            if (cur->key == key) return true;
        return false;
    };

    auto remove = [&](int key) {
        BstNode** slot = &root;
        while (*slot && (*slot)->key != key) slot = key < (*slot)->key ? &(*slot)->left : &(*slot)->right;
        if (!*slot) return;
        BstNode* cur = *slot;
        if (cur->left && cur->right) {
            BstNode** succ = &cur->right;            // leftmost node of the right subtree
            while ((*succ)->left) succ = &(*succ)->left;
            cur->key = (*succ)->key;
            slot = succ;                             // now remove the successor, which has no left child
            cur = *slot;
        }
        *slot = cur->left ? cur->left : cur->right;
        delete cur;
    };

    for (auto& op : operations) {
        if (op[0] == 0) insert(op[1]);
        else if (op[0] == 1) out.push_back(search(op[1]) ? 1 : 0);
        else remove(op[1]);
    }
    return out;
}
