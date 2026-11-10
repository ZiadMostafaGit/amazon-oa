// The set of prefix XORs never changes, so the answer is the maximum XOR of two prefix values: a bitwise trie. O(n * 30).
int maximumValue(vector<int>& arr) {
    const int BITS = 30;
    vector<array<int, 2>> trie{{0, 0}};               // node 0 is the root; child 0 means absent
    auto insert = [&](int x) {
        int node = 0;
        for (int b = BITS - 1; b >= 0; b--) {
            int bit = (x >> b) & 1;
            if (!trie[node][bit]) {
                trie[node][bit] = trie.size();
                trie.push_back({0, 0});
            }
            node = trie[node][bit];
        }
    };
    auto bestWith = [&](int x) {
        int node = 0, res = 0;
        for (int b = BITS - 1; b >= 0; b--) {
            int want = 1 - ((x >> b) & 1);
            if (trie[node][want]) {
                res |= 1 << b;
                node = trie[node][want];
            } else {
                node = trie[node][1 - want];
            }
        }
        return res;
    };
    int best = 0, prefix = 0;
    insert(0);
    for (int v : arr) {
        prefix ^= v;
        best = max(best, bestWith(prefix));
        insert(prefix);
    }
    return best;
}
