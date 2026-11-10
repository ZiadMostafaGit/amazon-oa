// Bitmask DP over the valid words: keep every reachable letter mask with its best total length. O(n * reachable masks).
int maxUniqueCharacterSubsetLength(vector<string>& words) {
    vector<int> masks;
    for (const string& w : words) {
        int m = 0;
        bool ok = true;
        for (char ch : w) {
            int b = 1 << (ch - 'a');
            if (m & b) { ok = false; break; }
            m |= b;
        }
        if (ok) masks.push_back(m);
    }

    unordered_map<int, int> reachable{{0, 0}};
    int best = 0;
    for (int m : masks) {
        int bits = __builtin_popcount(m);
        vector<pair<int, int>> snapshot(reachable.begin(), reachable.end());
        for (auto [cur, len] : snapshot) {
            if (cur & m) continue;
            int nxt = cur | m, nl = len + bits;
            auto it = reachable.find(nxt);
            if (it == reachable.end() || nl > it->second) {
                reachable[nxt] = nl;
                best = max(best, nl);
            }
        }
    }
    return best;
}
