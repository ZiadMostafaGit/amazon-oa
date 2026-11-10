// Sort both lists by memory; two pointers (fg ascending, bg descending) find the best sum <= capacity and all pairs reaching it. O(n log n + output).
vector<vector<int>> optimalUtilization(int deviceCapacity, vector<vector<int>>& foregroundAppList, vector<vector<int>>& backgroundAppList) {
    auto byMemory = [](const vector<int>& a, const vector<int>& b) { return a[1] < b[1]; };
    vector<vector<int>> fg = foregroundAppList, bg = backgroundAppList;
    stable_sort(fg.begin(), fg.end(), byMemory);
    stable_sort(bg.begin(), bg.end(), byMemory);
    long long best = -1;
    vector<vector<int>> pairs;
    int i = 0, j = (int)bg.size() - 1;
    while (i < (int)fg.size() && j >= 0) {
        long long s = (long long)fg[i][1] + bg[j][1];
        if (s > deviceCapacity) {
            j--;
            continue;
        }
        if (s > best) {
            best = s;
            pairs.clear();
        }
        if (s == best) {
            // every background app with this same memory pairs with fg[i]
            for (int k = j; k >= 0 && bg[k][1] == bg[j][1]; k--) pairs.push_back({fg[i][0], bg[k][0]});
        }
        i++;
    }
    if (pairs.empty()) return {{}};
    sort(pairs.begin(), pairs.end());
    return pairs;
}
