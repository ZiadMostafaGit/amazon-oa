// Binary search the target throughput T: reaching T costs sum((ceil(T / t) - 1) * c), which only grows with T. O(n log range).
long long maximizePipelineThroughput(vector<int>& throughput, vector<int>& scalingCost, long long budget) {
    size_t n = min(throughput.size(), scalingCost.size());
    auto cost = [&](long long T) {
        long long total = 0;
        for (size_t i = 0; i < n; i++) {
            long long t = throughput[i];
            long long steps = (T + t - 1) / t - 1;
            if (steps > 0) {
                total += steps * scalingCost[i];
                if (total > budget) return total;   // stop before it can overflow
            }
        }
        return total;
    };
    long long lo = *min_element(throughput.begin(), throughput.end());   // always reachable for free
    __int128 hiBound = LLONG_MAX;
    for (size_t i = 0; i < n; i++)
        hiBound = min(hiBound, (__int128)throughput[i] * (budget / scalingCost[i] + 1));
    long long hi = (long long)hiBound;
    while (lo < hi) {
        long long mid = lo + (hi - lo + 1) / 2;
        if (cost(mid) <= budget) lo = mid;
        else hi = mid - 1;
    }
    return lo;
}
