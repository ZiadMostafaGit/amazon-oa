// Count equal pairs, plus (word, proper suffix) pairs looked up in a frequency map. O(n * L^2).
long long solution(vector<string>& words) {
    unordered_map<string, long long> cnt;
    for (const string& w : words) cnt[w]++;
    long long total = 0;
    for (auto& [w, c] : cnt) {
        total += c * (c - 1) / 2;
        for (size_t k = 1; k < w.size(); k++) {
            auto it = cnt.find(w.substr(k));
            if (it != cnt.end()) total += c * it->second;
        }
    }
    return total;
}
