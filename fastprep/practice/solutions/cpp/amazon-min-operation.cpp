// Each operation removes two different locations or one alone: answer = max(most frequent count, ceil(n/2)). O(n).
int minOperation(int m, vector<int>& locations) {
    int n = locations.size();
    if (n == 0) return 0;
    unordered_map<int, int> cnt;
    int best = 0;
    for (int x : locations) best = max(best, ++cnt[x]);
    return max(best, (n + 1) / 2);
}
