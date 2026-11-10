// Sweep line over inclusive intervals (+1 at start, -1 just after end), tracking the most concurrent tasks. O(n log n).
int getMinMachines(vector<int>& start, vector<int>& end) {
    vector<pair<long long, int>> events;
    for (size_t i = 0; i < min(start.size(), end.size()); i++) {
        events.push_back({start[i], 1});
        events.push_back({(long long)end[i] + 1, -1});
    }
    sort(events.begin(), events.end());
    int cur = 0, best = 0;
    for (auto& [time, d] : events) best = max(best, cur += d);
    return best;
}
