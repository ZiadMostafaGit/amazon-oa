// Group equal values, then for each distinct value enumerate its one-swap variants and match counts. O(n * d^2).
int countOneSwapPairs(vector<int>& numbers) {
    unordered_map<long long, long long> freq;
    for (int x : numbers) freq[x]++;
    long long total = 0;
    for (auto& [value, count] : freq) {
        total += count * (count - 1) / 2;
        string s = to_string(value);
        set<long long> variants;
        for (size_t i = 0; i < s.size(); i++) {
            for (size_t j = i + 1; j < s.size(); j++) {
                if (s[i] == s[j]) continue;
                string t = s;
                swap(t[i], t[j]);
                if (t[0] == '0') continue;
                variants.insert(stoll(t));
            }
        }
        for (long long other : variants) {
            if (other > value) {
                auto it = freq.find(other);
                if (it != freq.end()) total += count * it->second;
            }
        }
    }
    return (int)total;
}
