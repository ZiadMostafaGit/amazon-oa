// The first differing letter of each adjacent word pair gives an edge; Kahn's sort with a min-heap gives the smallest valid order. O(total chars).
string alienOrder(vector<string>& words) {
    set<char> letters;
    for (const string& w : words) letters.insert(w.begin(), w.end());
    map<char, set<char>> adj;
    map<char, int> indeg;
    for (char c : letters) { adj[c]; indeg[c] = 0; }
    for (size_t i = 0; i + 1 < words.size(); i++) {
        const string &a = words[i], &b = words[i + 1];
        bool found = false;
        for (size_t j = 0; j < min(a.size(), b.size()); j++) {
            if (a[j] != b[j]) {
                if (adj[a[j]].insert(b[j]).second) indeg[b[j]]++;
                found = true;
                break;
            }
        }
        if (!found && a.size() > b.size()) return "";   // a longer word before its own prefix
    }
    priority_queue<char, vector<char>, greater<char>> heap;
    for (char c : letters)
        if (indeg[c] == 0) heap.push(c);
    string out;
    while (!heap.empty()) {
        char c = heap.top();
        heap.pop();
        out += c;
        for (char nxt : adj[c])
            if (--indeg[nxt] == 0) heap.push(nxt);
    }
    return out.size() == letters.size() ? out : "";
}
