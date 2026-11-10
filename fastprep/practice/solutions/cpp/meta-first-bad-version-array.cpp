// Binary search for the first true in a monotone boolean array. O(log n).
int firstBadVersion(vector<bool>& bad) {
    int lo = 0, hi = (int)bad.size() - 1, ans = -1;
    while (lo <= hi) {
        int mid = lo + (hi - lo) / 2;
        if (bad[mid]) { ans = mid; hi = mid - 1; }
        else lo = mid + 1;
    }
    return ans;
}
