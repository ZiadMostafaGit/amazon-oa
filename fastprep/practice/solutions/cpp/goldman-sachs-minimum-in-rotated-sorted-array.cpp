// Binary search on the rotation pivot: compare mid against the last element. O(log n).
int findMinimum(vector<int>& values) {
    int lo = 0, hi = (int)values.size() - 1;
    while (lo < hi) {
        int mid = lo + (hi - lo) / 2;
        if (values[mid] > values[hi]) lo = mid + 1;
        else hi = mid;
    }
    return values[lo];
}
