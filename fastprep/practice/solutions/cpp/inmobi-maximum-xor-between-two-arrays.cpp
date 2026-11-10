// Binary trie over arr2's bits; each arr1 value greedily takes the opposite bit from the top down. O((n + m) * 31).
int maximumXorBetweenArrays(vector<int>& arr1, vector<int>& arr2) {
    const int BITS = 30;
    vector<array<int, 2>> trie{{0, 0}};               // node 0 is the root; child 0 means absent
    for (int v : arr2) {
        int node = 0;
        for (int i = BITS; i >= 0; i--) {
            int b = (v >> i) & 1;
            if (!trie[node][b]) {
                trie[node][b] = trie.size();
                trie.push_back({0, 0});
            }
            node = trie[node][b];
        }
    }
    int best = 0;
    for (int v : arr1) {
        int node = 0, cur = 0;
        for (int i = BITS; i >= 0; i--) {
            int b = (v >> i) & 1;
            if (trie[node][1 - b]) {
                cur |= 1 << i;
                node = trie[node][1 - b];
            } else {
                node = trie[node][b];
            }
        }
        best = max(best, cur);
    }
    return best;
}
