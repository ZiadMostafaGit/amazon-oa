// Monotonic increasing stack: popping a bar fixes the widest rectangle of its height. O(n).
int largestRectangleArea(vector<int>& heights) {
    int n = heights.size();
    vector<int> stack;   // indices with increasing heights
    long long best = 0;
    for (int i = 0; i <= n; i++) {
        int h = i == n ? 0 : heights[i];
        while (!stack.empty() && heights[stack.back()] >= h) {
            int top = stack.back();
            stack.pop_back();
            int left = stack.empty() ? 0 : stack.back() + 1;
            best = max(best, (long long)heights[top] * (i - left));
        }
        stack.push_back(i);
    }
    return best;
}
