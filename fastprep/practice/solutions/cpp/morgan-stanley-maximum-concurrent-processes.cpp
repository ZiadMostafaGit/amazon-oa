// Sweep line over +1 at start and -1 at end + 1 (inclusive ends), sorted by time. O(n log n).
int maximumConcurrentProcesses(vector<vector<int>>& processLogs) {
    vector<pair<long long, int>> events;
    for (auto& p : processLogs) {
        events.push_back({p[0], 1});
        events.push_back({(long long)p[1] + 1, -1});
    }
    sort(events.begin(), events.end());
    int best = 0, cur = 0;
    for (auto& [time, delta] : events) best = max(best, cur += delta);
    return best;
}
