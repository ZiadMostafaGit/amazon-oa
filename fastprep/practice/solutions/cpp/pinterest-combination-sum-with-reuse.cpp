// Backtracking over sorted candidates, reusing the current index; DFS order is lexicographic. Exponential in target.
vector<vector<int>> combinationSumReuse(vector<int>& candidates, int target) {
    vector<int> vals(candidates);
    sort(vals.begin(), vals.end());
    int n = vals.size();
    vector<vector<int>> res;
    vector<int> path;

    function<void(int, int)> dfs = [&](int start, int remaining) {
        if (remaining == 0) {
            res.push_back(path);
            return;
        }
        for (int i = start; i < n; i++) {
            if (vals[i] > remaining) break;
            path.push_back(vals[i]);
            dfs(i, remaining - vals[i]);
            path.pop_back();
        }
    };

    dfs(0, target);
    return res;
}
