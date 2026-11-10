// Binary search the largest gap d such that greedily placing cows leftmost-first fits k of them. O(n log n + n log range).
int maximumMinimumDistance(vector<int>& stalls, int k) {
    vector<int> s = stalls;
    sort(s.begin(), s.end());
    auto fits = [&](long long d) {
        int placed = 1;
        long long last = s[0];
        for (size_t i = 1; i < s.size(); i++) {
            if (s[i] - last >= d) {
                placed++;
                last = s[i];
                if (placed >= k) return true;
            }
        }
        return placed >= k;
    };
    long long lo = 1, hi = (long long)s.back() - s[0];
    while (lo < hi) {
        long long mid = (lo + hi + 1) / 2;
        if (fits(mid)) lo = mid;
        else hi = mid - 1;
    }
    return lo;
}
