// For each operating count k, exactly the k robots with threshold < k operate and none has threshold k. O(n log n).
int countStableConfigurations(vector<int>& coordinationThreshold) {
    int n = coordinationThreshold.size();
    vector<int> t = coordinationThreshold;
    sort(t.begin(), t.end());
    int ans = 0;
    for (int k = 0; k <= n; k++) {
        int lo = lower_bound(t.begin(), t.end(), k) - t.begin();
        int hi = upper_bound(t.begin(), t.end(), k) - t.begin();
        if (lo == k && hi == lo) ans++;
    }
    return ans;
}
