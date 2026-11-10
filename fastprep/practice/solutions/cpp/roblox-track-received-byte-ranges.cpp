// Keep disjoint ranges sorted; for each chunk binary-search the window it touches and splice in the merged range. O(n^2) worst case.
vector<vector<string>> trackReceivedByteRanges(vector<vector<long long>>& chunks) {
    vector<long long> starts, ends;
    vector<vector<string>> out;
    for (auto& c : chunks) {
        long long s = c[0], e = c[1];
        // first range whose end >= s - 1 (touches or overlaps)
        int lo = lower_bound(ends.begin(), ends.end(), s - 1) - ends.begin();
        // first range whose start > e + 1 (past the merge window)
        int hi = upper_bound(starts.begin(), starts.end(), e + 1) - starts.begin();
        if (lo < hi) {
            s = min(s, starts[lo]);
            e = max(e, ends[hi - 1]);
        }
        starts.erase(starts.begin() + lo, starts.begin() + max(lo, hi));
        ends.erase(ends.begin() + lo, ends.begin() + max(lo, hi));
        starts.insert(starts.begin() + lo, s);
        ends.insert(ends.begin() + lo, e);

        vector<string> snapshot;
        for (size_t i = 0; i < starts.size(); i++)
            snapshot.push_back(to_string(starts[i]) + ":" + to_string(ends[i]));
        out.push_back(snapshot);
    }
    return out;
}
