// Match each source char to the earliest unused equal char in target, then the answer is the inversion count of that
// position permutation (Fenwick tree). O(n log n).
long long minimumAdjacentSwaps(string& source, string& target) {
    int n = source.size();
    unordered_map<char, deque<int>> slots;
    for (int i = 0; i < (int)target.size(); i++) slots[target[i]].push_back(i);

    vector<int> perm(n);
    for (int i = 0; i < n; i++) {
        perm[i] = slots[source[i]].front();
        slots[source[i]].pop_front();
    }

    vector<int> tree(n + 1, 0);
    long long inv = 0;
    for (int i = n - 1; i >= 0; i--) {
        for (int j = perm[i]; j > 0; j -= j & -j) inv += tree[j];  // seen values < perm[i]
        for (int j = perm[i] + 1; j <= n; j += j & -j) tree[j]++;
    }
    return inv;
}
