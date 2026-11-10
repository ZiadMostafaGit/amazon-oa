// Binary search on the capacity, greedily counting the days each candidate needs. O(n log(sum)).
int solve(vector<int>& weights, int days) {
    auto needed = [&](long long cap) {
        int d = 1;
        long long cur = 0;
        for (int w : weights) {
            if (cur + w > cap) { d++; cur = 0; }
            cur += w;
        }
        return d;
    };
    long long lo = *max_element(weights.begin(), weights.end());
    long long hi = accumulate(weights.begin(), weights.end(), 0LL);
    while (lo < hi) {
        long long mid = (lo + hi) / 2;
        if (needed(mid) <= days) hi = mid;
        else lo = mid + 1;
    }
    return lo;
}
