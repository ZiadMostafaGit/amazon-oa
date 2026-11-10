// Backtracking over the sorted values with a used[] array, so permutations come out in lexicographic order. O(n * n!).
vector<vector<int>> permute(vector<int>& nums) {
    vector<int> values(nums);
    sort(values.begin(), values.end());
    int n = values.size();
    vector<bool> used(n, false);
    vector<int> current;
    vector<vector<int>> result;

    function<void()> backtrack = [&]() {
        if ((int)current.size() == n) {
            result.push_back(current);
            return;
        }
        for (int i = 0; i < n; i++) {
            if (used[i]) continue;
            used[i] = true;
            current.push_back(values[i]);
            backtrack();
            current.pop_back();
            used[i] = false;
        }
    };

    backtrack();
    return result;
}
