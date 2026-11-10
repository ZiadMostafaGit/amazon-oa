// Tree DP: take[v] = value + sum skip[children]; skip[v] = sum max(take, skip) of children. Parents come before
// children, so a reverse index scan is a post-order. O(n).
int maxTreeSum(vector<vector<int>>& nodes) {
    int n = nodes.size();
    vector<long long> take(n), skip(n, 0);
    for (int i = 0; i < n; i++) take[i] = nodes[i][0];
    for (int i = n - 1; i > 0; i--) {
        int p = nodes[i][1];
        take[p] += skip[i];
        skip[p] += max(take[i], skip[i]);
    }
    return max(take[0], skip[0]);
}
