// Interleaving the most frequent value optimally leaves n - maxFrequency ascents. O(n).
int getMaxIncrements(vector<int>& scores) {
    if (scores.empty()) return 0;
    unordered_map<int, int> cnt;
    int maxf = 0;
    for (int s : scores) maxf = max(maxf, ++cnt[s]);
    return (int)scores.size() - maxf;
}
