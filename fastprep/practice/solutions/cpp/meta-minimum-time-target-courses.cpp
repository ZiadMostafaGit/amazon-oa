// Memoized DFS over prerequisites: finish[c] = duration[c] + max finish of its prerequisites; answer = max over targets. O(n + m).
long long minimumTimeForTargets(vector<int>& durations, vector<vector<int>>& prerequisites, vector<int>& targets) {
    int n = durations.size();
    vector<vector<int>> preds(n);
    auto at = [n](int x) { return x < 0 ? x + n : x; };   // negative ids count from the end, as in the reference
    for (auto& p : prerequisites) preds[at(p[0])].push_back(at(p[1]));

    vector<long long> finish(n, -1);                  // -1 = not computed yet
    long long answer = 0;
    for (int raw : targets) {
        int t = at(raw);
        vector<pair<int, size_t>> stack{{t, 0}};      // explicit stack: (course, next prerequisite index)
        while (!stack.empty()) {
            auto [node, idx] = stack.back();
            stack.pop_back();
            if (finish[node] >= 0) continue;
            const auto& plist = preds[node];
            if (idx < plist.size()) {
                stack.push_back({node, idx + 1});
                if (finish[plist[idx]] < 0) stack.push_back({plist[idx], 0});
            } else {
                long long best = 0;
                for (int p : plist) best = max(best, finish[p]);
                finish[node] = best + durations[node];
            }
        }
        answer = max(answer, finish[t]);
    }
    return answer;
}
