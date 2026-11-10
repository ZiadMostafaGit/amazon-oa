// Binary search the water level; since a^2 + b^2 <= (a + b)^2, landing on every dry rock is optimal. O(n log n + n log CAP).
int maxWaterHeight(int width, int numRocks, int maxJump, long long maxEnergy, vector<int>& x, vector<int>& heights) {
    const int CAP = 1000000000;
    vector<int> order(x.size());
    iota(order.begin(), order.end(), 0);
    stable_sort(order.begin(), order.end(), [&](int a, int b) { return x[a] < x[b]; });
    vector<long long> xs, hs;
    for (int i : order) { xs.push_back(x[i]); hs.push_back(heights[i]); }

    auto feasible = [&](long long level) {
        long long prev = 0, energy = 0;
        for (size_t i = 0; i < xs.size(); i++) {
            if (hs[i] < level) continue;   // submerged
            long long gap = xs[i] - prev;
            if (gap > maxJump) return false;
            energy += gap * gap;
            if (energy > maxEnergy) return false;
            prev = xs[i];
        }
        long long gap = width - prev;
        if (gap > maxJump) return false;
        energy += gap * gap;
        return energy <= maxEnergy;
    };

    if (!feasible(0)) return -1;
    long long lo = 0, hi = CAP;
    while (lo < hi) {
        long long mid = (lo + hi + 1) / 2;
        if (feasible(mid)) lo = mid;
        else hi = mid - 1;
    }
    return lo;
}
