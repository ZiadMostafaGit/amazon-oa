// Binary search the capability c; for a fixed c, greedily take each allowed value (<= c) whose left neighbour was not taken. O(n log range).
int minimumSelectionCapability(vector<int>& values, int count) {
    int n = values.size();
    auto enough = [&](long long c) {
        int taken = 0;
        for (int i = 0; i < n;) {
            if (values[i] <= c) {
                if (++taken >= count) return true;
                i += 2;
            } else {
                i++;
            }
        }
        return taken >= count;
    };
    long long lo = *min_element(values.begin(), values.end());
    long long hi = *max_element(values.begin(), values.end());
    while (lo < hi) {
        long long mid = lo + (hi - lo) / 2;
        if (enough(mid)) hi = mid;
        else lo = mid + 1;
    }
    return lo;
}
