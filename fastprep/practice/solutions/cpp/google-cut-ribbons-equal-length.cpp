// Binary search the largest length L with sum(r / L) >= k. O(n log max).
int maxLength(vector<int>& ribbons, int k) {
    auto pieces = [&](long long len) {
        long long total = 0;
        for (int r : ribbons) total += r / len;
        return total;
    };
    long long lo = 1, hi = *max_element(ribbons.begin(), ribbons.end());
    while (lo < hi) {
        long long mid = (lo + hi + 1) / 2;
        if (pieces(mid) >= k) lo = mid;
        else hi = mid - 1;
    }
    return lo;
}
