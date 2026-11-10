// Binary search the speed k; for a fixed k, greedily give each rider as many consecutive orders as fit and count riders. O(n log max).
int minimumMultiRiderSpeed(vector<int>& workloads, int riders, int hoursPerRider) {
    auto ridersNeeded = [&](long long k) {
        int used = 1;
        long long left = hoursPerRider;
        for (int w : workloads) {
            long long h = (w + k - 1) / k;
            if (h > hoursPerRider) return riders + 1;
            if (h > left) {
                used++;
                left = hoursPerRider;
                if (used > riders) return used;
            }
            left -= h;
        }
        return used;
    };
    long long lo = 1, hi = *max_element(workloads.begin(), workloads.end());
    while (lo < hi) {
        long long mid = (lo + hi) / 2;
        if (ridersNeeded(mid) <= riders) hi = mid;
        else lo = mid + 1;
    }
    return lo;
}
