// Group by a 26-entry letter-count vector, then sort each group and order groups by first word. O(n * L + sorting).
vector<vector<string>> groupAnagrams(vector<string>& strs) {
    map<array<int, 26>, vector<string>> buckets;
    for (const string& s : strs) {
        array<int, 26> cnt{};
        for (char ch : s) cnt[ch - 'a']++;
        buckets[cnt].push_back(s);
    }
    vector<vector<string>> groups;
    for (auto& [key, g] : buckets) {
        sort(g.begin(), g.end());
        groups.push_back(g);
    }
    sort(groups.begin(), groups.end(),
         [](const vector<string>& a, const vector<string>& b) { return a[0] < b[0]; });
    return groups;
}
