// Prefix XOR bitmask of letter parities; the longest span between two equal masks has every letter an even number of times. O(n).
int solution(string& S) {
    unordered_map<int, int> first{{0, -1}};
    int mask = 0, best = 0;
    for (int i = 0; i < (int)S.size(); i++) {
        mask ^= 1 << (S[i] - 'a');
        auto it = first.find(mask);
        if (it != first.end()) best = max(best, i - it->second);
        else first[mask] = i;
    }
    return best;
}
