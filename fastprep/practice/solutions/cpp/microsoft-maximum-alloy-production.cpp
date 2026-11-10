// Binary search the number of units u: buying for u units costs sum(max(0, u*comp - stock) * cost), monotone in u. O(n log range).
long long maxAlloyUnits(vector<int>& composition, vector<int>& stock, vector<int>& cost, long long budget) {
    size_t n = min({composition.size(), stock.size(), cost.size()});
    auto spend = [&](long long u) {
        long long total = 0;
        for (size_t i = 0; i < n; i++) {
            long long need = u * composition[i] - stock[i];
            if (need > 0) {
                total += need * cost[i];
                if (total > budget) return total;
            }
        }
        return total;
    };
    long long lo = 0, hi = LLONG_MAX;
    for (size_t i = 0; i < n; i++)
        hi = min(hi, (stock[i] + budget / cost[i]) / composition[i]);
    while (lo < hi) {
        long long mid = lo + (hi - lo + 1) / 2;
        if (spend(mid) <= budget) lo = mid;
        else hi = mid - 1;
    }
    return lo;
}
