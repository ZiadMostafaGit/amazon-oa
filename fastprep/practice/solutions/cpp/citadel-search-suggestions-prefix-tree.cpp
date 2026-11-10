// Sort the products once, then binary search each growing prefix and take up to three matches. O(n log n + q log n).
vector<vector<string>> searchSuggestions(vector<string>& products, string& query) {
    vector<string> items = products;
    sort(items.begin(), items.end());
    vector<vector<string>> result;
    string prefix;
    bool dead = false;                                // once nothing matches, longer prefixes cannot match either
    for (char ch : query) {
        prefix += ch;
        vector<string> matches;
        if (!dead) {
            auto it = lower_bound(items.begin(), items.end(), prefix);
            for (; it != items.end() && matches.size() < 3 && it->compare(0, prefix.size(), prefix) == 0; ++it)
                matches.push_back(*it);
            if (matches.empty()) dead = true;
        }
        result.push_back(matches);
    }
    return result;
}
