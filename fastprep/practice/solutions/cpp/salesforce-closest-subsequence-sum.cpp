// Meet in the middle: all subset sums of each half, sort one, binary-search the best partner for each sum of the other. O(2^(n/2) * n).
static vector<long long> subsetSums(const vector<int>& nums, int from, int to) {
    vector<long long> out = {0};
    for (int i = from; i < to; i++) {
        int sz = out.size();
        for (int j = 0; j < sz; j++) out.push_back(out[j] + nums[i]);
    }
    return out;
}

int minAbsDifference(vector<int>& nums, int goal) {
    int half = nums.size() / 2;
    vector<long long> left = subsetSums(nums, 0, half);
    vector<long long> right = subsetSums(nums, half, nums.size());
    sort(right.begin(), right.end());
    long long best = llabs((long long)goal);
    for (long long s : left) {
        long long need = goal - s;
        auto it = lower_bound(right.begin(), right.end(), need);
        if (it != right.end()) best = min(best, *it - need);
        if (it != right.begin()) best = min(best, need - *prev(it));
        if (best == 0) return 0;
    }
    return best;
}
