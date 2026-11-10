// Subtree sums via reverse index order (parent[i] < i), then cut the edge above i minimizing |total - 2*subtree|. O(n).
int drainagePartition(vector<int>& parent, vector<int>& input) {
    int n = parent.size();
    vector<long long> sub(input.begin(), input.end());
    for (int i = n - 1; i > 0; i--) sub[parent[i]] += sub[i];
    if (n < 2) return 0;
    long long total = sub[0], best = LLONG_MAX;
    for (int i = 1; i < n; i++) best = min(best, llabs(total - 2 * sub[i]));
    return best;
}
