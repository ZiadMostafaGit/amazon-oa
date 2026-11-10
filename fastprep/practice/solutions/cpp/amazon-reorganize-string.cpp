// Greedy max-heap on remaining counts (ties go to the smaller letter), holding the last letter back one step. O(n log 26).
string reorganizeString(string& s) {
    int n = s.size();
    if (n == 0) return "";
    vector<int> counts(26, 0);
    for (char ch : s) counts[ch - 'a']++;
    if (*max_element(counts.begin(), counts.end()) > (n + 1) / 2) return "";

    // min-heap on (-count, letter): most remaining first, then smallest letter
    using Item = pair<int, int>;
    priority_queue<Item, vector<Item>, greater<Item>> heap;
    for (int c = 0; c < 26; c++)
        if (counts[c] > 0) heap.push({-counts[c], c});

    string out;
    optional<Item> held;   // the letter just used, kept out for one step
    while (!heap.empty()) {
        auto [negc, c] = heap.top();
        heap.pop();
        out += char('a' + c);
        negc++;
        if (held) { heap.push(*held); held.reset(); }
        if (negc < 0) held = Item{negc, c};
    }
    return held ? "" : out;
}
