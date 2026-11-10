// Sweep line over start/end events (+1 on start, -1 on end; ends sort first at equal times), tracking the peak overlap. O(n log n).
int minMeetingRooms(vector<vector<int>>& intervals) {
    vector<pair<int, int>> events;
    for (auto& iv : intervals) {
        events.push_back({iv[0], 1});
        events.push_back({iv[1], -1});
    }
    sort(events.begin(), events.end());
    int current = 0, best = 0;
    for (auto& [time, delta] : events) best = max(best, current += delta);
    return best;
}
