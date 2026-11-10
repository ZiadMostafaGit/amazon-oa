// Count frequencies: the most frequent type forces (maxf - 1) frames of length cooldown + 1, plus one slot per tied type. O(n).
int leastInterval(vector<int>& tasks, int cooldown) {
    unordered_map<int, int> cnt;
    for (int t : tasks) cnt[t]++;
    int maxf = 0, ties = 0;
    for (auto& [task, f] : cnt) maxf = max(maxf, f);
    for (auto& [task, f] : cnt) ties += f == maxf;
    long long frames = (long long)(maxf - 1) * (cooldown + 1) + ties;
    return max<long long>(tasks.size(), frames);
}
