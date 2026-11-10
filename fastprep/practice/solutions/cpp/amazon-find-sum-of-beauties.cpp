// Build the concatenated array from de-duplicated ranges, sort it, and binary-search the count of smaller values for each uncovered index. O((n + L) log L).
int findSumOfBeauties(vector<int>& arr, vector<vector<int>>& pairs) {
    int n = arr.size();
    vector<bool> covered(n, false);
    vector<int> beautiful;
    set<pair<int, int>> seen;

    for (auto& p : pairs) {
        if (p.empty()) continue;
        int l = p[0], r = p[1];
        if (l > r) swap(l, r);
        l = max(l, 0);
        r = min(r, n - 1);
        if (l > r || !seen.insert({l, r}).second) continue;
        for (int i = l; i <= r; i++) {
            covered[i] = true;
            beautiful.push_back(arr[i]);
        }
    }

    sort(beautiful.begin(), beautiful.end());
    long long total = 0;
    for (int i = 0; i < n; i++)
        if (!covered[i])
            total += lower_bound(beautiful.begin(), beautiful.end(), arr[i]) - beautiful.begin();
    return total;
}
