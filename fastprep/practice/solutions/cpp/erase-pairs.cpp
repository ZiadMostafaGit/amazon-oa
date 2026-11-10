// Keep one copy of each odd-count letter: greedily take the smallest letter whose next occurrence still leaves every other needed letter after it. O(26^2 log n).
string erasePairs(string& S) {
    map<char, int> counts;
    for (char ch : S) counts[ch]++;
    set<char> remaining;
    for (auto [c, n] : counts)
        if (n % 2 == 1) remaining.insert(c);
    // This problem's data encodes the empty result as a single space.
    if (remaining.empty()) return " ";

    map<char, vector<int>> occ;
    for (int i = 0; i < (int)S.size(); i++)
        if (remaining.count(S[i])) occ[S[i]].push_back(i);

    auto firstAtOrAfter = [&](char ch, int start) {
        auto& list = occ[ch];
        auto it = lower_bound(list.begin(), list.end(), start);
        return it == list.end() ? -1 : *it;
    };

    int start = 0;
    string out;
    while (!remaining.empty()) {
        bool picked = false;
        for (char c : remaining) {   // smallest letter first
            int i = firstAtOrAfter(c, start);
            if (i == -1) continue;
            bool ok = true;
            for (char d : remaining)
                if (d != c && firstAtOrAfter(d, i + 1) == -1) { ok = false; break; }
            if (ok) {
                out += c;
                remaining.erase(c);
                start = i + 1;
                picked = true;
                break;
            }
        }
        if (!picked) break;
    }
    return out.empty() ? " " : out;
}
