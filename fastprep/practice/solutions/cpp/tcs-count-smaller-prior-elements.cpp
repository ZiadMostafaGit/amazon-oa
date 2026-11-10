// Fenwick tree over value ranks: before inserting nums[i], the prefix count of smaller ranks is the answer. O(n log n).
vector<int> countSmallerBefore(vector<int>& nums) {
    vector<int> sorted(nums);
    sort(sorted.begin(), sorted.end());
    sorted.erase(unique(sorted.begin(), sorted.end()), sorted.end());
    int m = sorted.size();
    vector<int> tree(m + 1, 0);
    vector<int> out;
    for (int v : nums) {
        int r = lower_bound(sorted.begin(), sorted.end(), v) - sorted.begin() + 1;
        int s = 0;
        for (int i = r - 1; i > 0; i -= i & -i) s += tree[i];  // ranks 1..r-1
        out.push_back(s);
        for (int i = r; i <= m; i += i & -i) tree[i]++;
    }
    return out;
}
