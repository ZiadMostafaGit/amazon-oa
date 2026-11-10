// Binary search the smallest speed k whose total hours sum(ceil(p / k)) fits in h. O(n log max).
int minEatingSpeed(vector<int>& piles, int h) {
    auto hours = [&](long long k) {
        long long total = 0;
        for (int p : piles) total += (p + k - 1) / k;
        return total;
    };
    int lo = 1, hi = *max_element(piles.begin(), piles.end());
    while (lo < hi) {
        int mid = lo + (hi - lo) / 2;
        if (hours(mid) <= h) hi = mid;
        else lo = mid + 1;
    }
    return lo;
}
