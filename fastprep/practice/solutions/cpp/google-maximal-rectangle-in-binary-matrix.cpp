// Each row is the floor of a histogram of 1-runs ending there; take the best largest-rectangle-in-histogram over all rows. O(rows * cols).
int maximalRectangle(vector<vector<int>>& matrix) {
    if (matrix.empty() || matrix[0].empty()) return 0;
    int cols = matrix[0].size();
    vector<int> heights(cols, 0);
    int best = 0;
    for (auto& row : matrix) {
        for (int j = 0; j < cols; j++) heights[j] = row[j] == 1 ? heights[j] + 1 : 0;
        vector<int> stack;   // indices with increasing heights
        for (int i = 0; i <= cols; i++) {
            int h = i < cols ? heights[i] : 0;
            while (!stack.empty() && heights[stack.back()] >= h) {
                int top = heights[stack.back()];
                stack.pop_back();
                int left = stack.empty() ? 0 : stack.back() + 1;
                best = max(best, top * (i - left));
            }
            stack.push_back(i);
        }
    }
    return best;
}
