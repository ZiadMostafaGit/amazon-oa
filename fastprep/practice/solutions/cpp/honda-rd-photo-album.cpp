// Offline in reverse: the last photo's index is final. Going backwards, photo i takes the (index[i]+1)-th still-free
// slot, found by binary descent on a Fenwick tree of free slots. O(n log n).
vector<int> photoAlbum(vector<int>& index, vector<int>& identity) {
    int n = index.size();
    vector<int> tree(n + 1, 0);
    for (int i = 1; i <= n; i++) {  // O(n) build of an all-ones Fenwick tree
        tree[i]++;
        int j = i + (i & -i);
        if (j <= n) tree[j] += tree[i];
    }
    int LOG = 0;
    while ((1 << LOG) <= n) LOG++;
    vector<int> out(n, 0);
    for (int i = n - 1; i >= 0; i--) {
        int k = index[i] + 1, pos = 0;
        for (int b = LOG; b >= 0; b--) {
            int nxt = pos + (1 << b);
            if (nxt <= n && tree[nxt] < k) {
                pos = nxt;
                k -= tree[nxt];
            }
        }
        int slot = pos + 1;
        out[slot - 1] = identity[i];
        for (int j = slot; j <= n; j += j & -j) tree[j]--;
    }
    return out;
}
