// Post-order DFS returning (isBst, min, max, sum) per subtree, tracking the best BST sum seen. O(n).
struct SubInfo {
    bool isBst;
    long long lo, hi, sum;
};

static SubInfo maxSumBstDfs(TreeNode* node, long long& best) {
    if (!node) return {true, LLONG_MAX, LLONG_MIN, 0};
    SubInfo l = maxSumBstDfs(node->left, best);
    SubInfo r = maxSumBstDfs(node->right, best);
    if (l.isBst && r.isBst && l.hi < node->val && node->val < r.lo) {
        long long total = l.sum + r.sum + node->val;
        best = max(best, total);
        return {true, min(l.lo, (long long)node->val), max(r.hi, (long long)node->val), total};
    }
    return {false, LLONG_MIN, LLONG_MAX, 0};
}

int solve(TreeNode* root) {
    long long best = 0;
    maxSumBstDfs(root, best);
    return (int)best;
}
