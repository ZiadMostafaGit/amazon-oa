// Mark every ancestor of p, then climb from q until a marked node appears. O(n).
int lowestCommonAncestor(vector<int>& parent, int p, int q) {
    vector<bool> seen(parent.size(), false);
    for (; p != -1; p = parent[p]) seen[p] = true;
    while (!seen[q]) q = parent[q];
    return q;
}
