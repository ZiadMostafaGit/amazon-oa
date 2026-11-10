// One pass with value -> index: for each x, look up its complement target - x among earlier values. O(n).
vector<int> twoSum(vector<int>& nums, int target) {
    unordered_map<long long, int> indexOf;
    for (int j = 0; j < (int)nums.size(); j++) {
        auto it = indexOf.find((long long)target - nums[j]);
        if (it != indexOf.end()) return {it->second, j};
        indexOf.emplace(nums[j], j);  // keeps the first index of each value
    }
    return {};
}
