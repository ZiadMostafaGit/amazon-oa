// Sort timestamps, then a two-pointer sliding window spanning at most windowSize minutes. O(n log n).
int maxRequestInWindow(vector<int>& timestamp, int windowSize) {
    vector<int> ts = timestamp;
    sort(ts.begin(), ts.end());
    int best = 0, left = 0;
    for (int right = 0; right < (int)ts.size(); right++) {
        while ((long long)ts[right] - ts[left] > (long long)windowSize - 1) left++;
        best = max(best, right - left + 1);
    }
    return best;
}
