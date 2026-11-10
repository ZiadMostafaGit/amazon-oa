// Compress values to ranks, then scan right to left counting smaller values already seen with a Fenwick tree. O(n log n).
long long countInversions(vector<int>& nums) {
    vector<int> sorted(nums);
    sort(sorted.begin(), sorted.end());
    sorted.erase(unique(sorted.begin(), sorted.end()), sorted.end());
    int m = sorted.size();
    vector<int> tree(m + 1, 0);
    long long total = 0;
    for (int k = (int)nums.size() - 1; k >= 0; k--) {
        int r = lower_bound(sorted.begin(), sorted.end(), nums[k]) - sorted.begin() + 1;
        for (int i = r - 1; i > 0; i -= i & -i) total += tree[i];
        for (int i = r; i <= m; i += i & -i) tree[i]++;
    }
    return total;
}
