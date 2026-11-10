// Sort by start, then sweep and extend the current interval while the next one overlaps. O(n log n).
vector<vector<int>> merge(vector<vector<int>>& intervals) {
    if (intervals.empty()) return {};
    vector<vector<int>> ordered = intervals;
    sort(ordered.begin(), ordered.end(), [](auto& a, auto& b) {
        return make_pair(a[0], a[1]) < make_pair(b[0], b[1]);
    });
    vector<vector<int>> merged = {{ordered[0][0], ordered[0][1]}};
    for (size_t i = 1; i < ordered.size(); i++) {
        int start = ordered[i][0], end = ordered[i][1];
        auto& last = merged.back();
        if (start <= last[1]) last[1] = max(last[1], end);
        else merged.push_back({start, end});
    }
    return merged;
}
