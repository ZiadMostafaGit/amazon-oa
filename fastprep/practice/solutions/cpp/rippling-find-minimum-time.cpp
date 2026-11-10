// Binary search the processes per processor k, checking greedily largest process to largest capacity; time is 2k - 1. O(n log n).
int findMinimumTime(vector<int>& processSize, vector<int>& capacity) {
    int n = processSize.size();
    if (n == 0) return 0;
    if (capacity.empty() ||
        *max_element(processSize.begin(), processSize.end()) > *max_element(capacity.begin(), capacity.end()))
        return -1;
    vector<int> procs = processSize, caps = capacity;
    sort(procs.rbegin(), procs.rend());
    sort(caps.rbegin(), caps.rend());

    auto feasible = [&](int k) {
        int j = 0;
        for (int cap : caps) {
            if (j >= n) return true;
            if (procs[j] > cap) return false;
            for (int taken = 0; taken < k && j < n && procs[j] <= cap; taken++) j++;
        }
        return j >= n;
    };

    int lo = 1, hi = n;
    while (lo < hi) {
        int mid = (lo + hi) / 2;
        if (feasible(mid)) hi = mid;
        else lo = mid + 1;
    }
    return 2 * lo - 1;
}
