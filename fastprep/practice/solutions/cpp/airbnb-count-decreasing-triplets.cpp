// For each middle j: (# earlier values greater) * (# later values smaller), from two Fenwick passes over value ranks. O(n log n).
long long countDecreasingTriplets(vector<int>& nums) {
    int n = nums.size();
    if (n < 3) return 0;
    vector<int> sorted(nums);
    sort(sorted.begin(), sorted.end());
    sorted.erase(unique(sorted.begin(), sorted.end()), sorted.end());
    int m = sorted.size();
    vector<int> r(n);
    for (int i = 0; i < n; i++) r[i] = lower_bound(sorted.begin(), sorted.end(), nums[i]) - sorted.begin() + 1;

    vector<long long> greaterBefore(n), smallerAfter(n);
    vector<int> tree(m + 1, 0);
    for (int j = 0; j < n; j++) {  // earlier with rank > r[j] = seen - (earlier with rank <= r[j])
        int le = 0;
        for (int i = r[j]; i > 0; i -= i & -i) le += tree[i];
        greaterBefore[j] = j - le;
        for (int i = r[j]; i <= m; i += i & -i) tree[i]++;
    }
    fill(tree.begin(), tree.end(), 0);
    for (int j = n - 1; j >= 0; j--) {  // later with rank < r[j]
        int lt = 0;
        for (int i = r[j] - 1; i > 0; i -= i & -i) lt += tree[i];
        smallerAfter[j] = lt;
        for (int i = r[j]; i <= m; i += i & -i) tree[i]++;
    }
    long long total = 0;
    for (int j = 0; j < n; j++) total += greaterBefore[j] * smallerAfter[j];
    return total;
}
