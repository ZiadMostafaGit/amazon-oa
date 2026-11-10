// Unbounded knapsack with "at most n dollars": best[b] starts at 0 for every budget; sweep upward to allow rebuying. O(n * bundles).
int budgetShopping(int n, vector<int>& bundleQuantities, vector<int>& bundleCosts) {
    vector<long long> best(n + 1, 0);
    size_t bundles = min(bundleQuantities.size(), bundleCosts.size());  // zip semantics
    for (size_t i = 0; i < bundles; i++) {
        int q = bundleQuantities[i], c = bundleCosts[i];
        for (int b = c; b <= n; b++)
            best[b] = max(best[b], best[b - c] + q);
    }
    return best[n];
}
