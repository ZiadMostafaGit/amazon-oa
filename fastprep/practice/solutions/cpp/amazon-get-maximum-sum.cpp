// Aggregate health per server type in a hash map, then sum the k largest type totals. O(n log n).
long long getMaximumSum(vector<int>& health, vector<int>& serverType, int k) {
    unordered_map<int, long long> totals;
    for (size_t i = 0; i < health.size() && i < serverType.size(); i++) totals[serverType[i]] += health[i];
    vector<long long> sums;
    for (auto& [type, s] : totals) sums.push_back(s);
    sort(sums.rbegin(), sums.rend());
    long long result = 0;
    int m = sums.size();
    int take = k >= 0 ? min(k, m) : max(0, m + k);  // like Python's sums[:k]
    for (int i = 0; i < take; i++) result += sums[i];
    return result;
}
