// Values lie in 1..n-1, so each value names an index: negate a[v] on first visit; a value whose index is already negative is the duplicate. O(n).
int findDuplicateNumber(vector<int>& nums) {
    vector<int> a = nums;
    for (int x : a) {
        int v = abs(x);
        if (a[v] < 0) return v;
        a[v] = -a[v];
    }
    return -1;
}
