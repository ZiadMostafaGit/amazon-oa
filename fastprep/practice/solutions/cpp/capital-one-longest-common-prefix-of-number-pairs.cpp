// Put every decimal prefix of arr1's values in a hash set, then probe the prefixes of arr2's values. O((n + m) * digits).
int longestCommonPrefixLength(vector<int>& arr1, vector<int>& arr2) {
    unordered_set<string> prefixes;
    for (int v : arr1) {
        string s = to_string(v);
        for (size_t i = 1; i <= s.size(); i++) prefixes.insert(s.substr(0, i));
    }
    int best = 0;
    for (int v : arr2) {
        string s = to_string(v);
        for (size_t i = 1; i <= s.size(); i++) {
            if (!prefixes.count(s.substr(0, i))) break;
            best = max(best, (int)i);
        }
    }
    return best;
}
