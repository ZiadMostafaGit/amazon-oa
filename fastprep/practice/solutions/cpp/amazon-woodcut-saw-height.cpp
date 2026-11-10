// Binary search the saw height; the wood collected only shrinks as the blade rises. O(n log max).
int solve(vector<int>& heights, int requiredWood) {
    auto wood = [&](long long h) {
        long long total = 0;
        for (int x : heights)
            if (x > h) total += x - h;
        return total;
    };
    if (wood(0) < requiredWood) return -1;
    long long lo = 0, hi = heights.empty() ? 0 : *max_element(heights.begin(), heights.end());
    long long best = 0;
    while (lo <= hi) {
        long long mid = (lo + hi) / 2;
        if (wood(mid) >= requiredWood) { best = mid; lo = mid + 1; }
        else hi = mid - 1;
    }
    return best;
}
