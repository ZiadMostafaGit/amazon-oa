// Sorted backtracking; skip equal values at the same depth to avoid duplicate combinations. O(2^n).
vector<vector<int>> combinationSumOnce(vector<int>& candidates, int target) {
    vector<int> nums(candidates);
    sort(nums.begin(), nums.end());
    vector<vector<int>> out;
    vector<int> path;

    function<void(int, int)> go = [&](int start, int remain) {
        if (remain == 0) {
            out.push_back(path);
            return;
        }
        for (int i = start; i < (int)nums.size(); i++) {
            if (nums[i] > remain) break;
            if (i > start && nums[i] == nums[i - 1]) continue;
            path.push_back(nums[i]);
            go(i + 1, remain - nums[i]);
            path.pop_back();
        }
    };

    go(0, target);
    return out;
}
