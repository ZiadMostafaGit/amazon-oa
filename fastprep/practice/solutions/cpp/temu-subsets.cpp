// Combinations of each size k in increasing k, each size in index-lexicographic order (backtracking). O(n * 2^n).
vector<vector<int>> subsets(vector<int>& nums) {
    int n = nums.size();
    vector<vector<int>> out;
    vector<int> combo;
    function<void(int, int)> pick = [&](int start, int k) {
        if ((int)combo.size() == k) {
            out.push_back(combo);
            return;
        }
        for (int i = start; i < n; i++) {
            combo.push_back(nums[i]);
            pick(i + 1, k);
            combo.pop_back();
        }
    };
    for (int k = 0; k <= n; k++) pick(0, k);
    return out;
}
