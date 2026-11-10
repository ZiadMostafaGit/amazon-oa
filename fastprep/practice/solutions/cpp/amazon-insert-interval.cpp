// Three phases over the sorted list: copy intervals ending before the new one, absorb the overlaps, copy the rest. O(n).
vector<vector<int>> insertInterval(vector<vector<int>>& intervals, vector<int>& newInterval) {
    vector<vector<int>> res;
    int s = newInterval[0], e = newInterval[1];
    size_t i = 0, n = intervals.size();
    while (i < n && intervals[i][1] < s) res.push_back(intervals[i++]);
    while (i < n && intervals[i][0] <= e) {
        s = min(s, intervals[i][0]);
        e = max(e, intervals[i][1]);
        i++;
    }
    res.push_back({s, e});
    while (i < n) res.push_back(intervals[i++]);
    return res;
}
