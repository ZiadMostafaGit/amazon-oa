// Greedy activity selection: sort by end, keep each interval starting at or after the last kept end. O(n log n).
int minimumIntervalRemovals(vector<vector<int>>& intervals) {
    vector<vector<int>> order = intervals;
    stable_sort(order.begin(), order.end(), [](auto& a, auto& b) { return a[1] < b[1]; });
    int kept = 0;
    long long lastEnd = LLONG_MIN;
    for (auto& iv : order) {
        if (iv[0] >= lastEnd) {
            kept++;
            lastEnd = iv[1];
        }
    }
    return (int)intervals.size() - kept;
}
