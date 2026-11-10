// For each candidate process, the ones it misses end before its start or start after its end; count both by binary search. O(n log n).
int minimumProcessesToDrop(vector<int>& starts, vector<int>& ends) {
    int n = starts.size();
    if (n == 0) return 0;
    vector<int> ss = starts, es = ends;
    sort(ss.begin(), ss.end());
    sort(es.begin(), es.end());
    int best = n;
    for (int i = 0; i < n; i++) {
        int before = lower_bound(es.begin(), es.end(), starts[i]) - es.begin();      // ends < a
        int after = ss.end() - upper_bound(ss.begin(), ss.end(), ends[i]);           // starts > b
        best = min(best, before + after);
    }
    return best;
}
