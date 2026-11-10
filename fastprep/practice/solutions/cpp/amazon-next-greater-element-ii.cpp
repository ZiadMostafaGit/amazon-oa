// Circular next greater: walk the array twice, keeping a stack of indices still waiting for an answer. O(n).
vector<int> nextGreaterElements(vector<int>& nums) {
    int n = nums.size();
    vector<int> res(n, -1), stack;   // indices with values decreasing bottom to top
    for (int j = 0; j < 2 * n; j++) {
        int i = j % n;
        while (!stack.empty() && nums[stack.back()] < nums[i]) {
            res[stack.back()] = nums[i];
            stack.pop_back();
        }
        if (j < n) stack.push_back(i);
    }
    return res;
}
