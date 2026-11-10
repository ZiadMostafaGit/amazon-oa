// Sort by start; any meeting starting before the previous one ends is a clash. O(n log n).
bool canAttendMeetings(vector<vector<int>>& intervals) {
    vector<vector<int>> iv = intervals;
    sort(iv.begin(), iv.end());
    for (size_t i = 1; i < iv.size(); i++)
        if (iv[i][0] < iv[i - 1][1]) return false;
    return true;
}
