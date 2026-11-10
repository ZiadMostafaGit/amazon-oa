// Two pointers over both sorted lists, emitting [max(start), min(end)] when it is non-empty. O(n + m).
vector<vector<int>> intersectIntervalLists(vector<vector<int>>& firstList, vector<vector<int>>& secondList) {
    vector<vector<int>> res;
    size_t i = 0, j = 0;
    while (i < firstList.size() && j < secondList.size()) {
        int lo = max(firstList[i][0], secondList[j][0]);
        int hi = min(firstList[i][1], secondList[j][1]);
        if (lo <= hi) res.push_back({lo, hi});
        if (firstList[i][1] < secondList[j][1]) i++;
        else j++;
    }
    return res;
}
