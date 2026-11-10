// The LCA in an insertion-built BST is the first inserted value lying between p and q: that is where they split. O(n).
int bstLowestCommonAncestor(vector<int>& insertionOrder, int p, int q) {
    int lo = min(p, q), hi = max(p, q);
    for (int v : insertionOrder)
        if (lo <= v && v <= hi) return v;
    return -1;
}
