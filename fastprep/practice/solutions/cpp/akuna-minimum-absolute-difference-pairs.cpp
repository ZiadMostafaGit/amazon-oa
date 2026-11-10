// Sort, scan adjacent pairs to find the minimum gap, then collect pairs with that gap. O(n log n).
vector<vector<int>> minimumAbsoluteDifferencePairs(vector<int>& latencies) {
    vector<int> vals = latencies;
    sort(vals.begin(), vals.end());
    long long best = LLONG_MAX;
    for (size_t i = 0; i + 1 < vals.size(); i++)
        best = min(best, (long long)vals[i + 1] - vals[i]);
    vector<vector<int>> out;
    for (size_t i = 0; i + 1 < vals.size(); i++)
        if ((long long)vals[i + 1] - vals[i] == best) out.push_back({vals[i], vals[i + 1]});
    return out;
}
