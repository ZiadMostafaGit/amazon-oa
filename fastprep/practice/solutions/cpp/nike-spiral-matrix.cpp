// Peel the matrix layer by layer: top row, right column, bottom row, left column, then shrink the bounds. O(m * n).
vector<int> spiralOrder(vector<vector<int>>& matrix) {
    if (matrix.empty() || matrix[0].empty()) return {};
    int top = 0, bot = matrix.size() - 1, left = 0, right = matrix[0].size() - 1;
    vector<int> out;
    while (top <= bot && left <= right) {
        for (int c = left; c <= right; c++) out.push_back(matrix[top][c]);
        for (int r = top + 1; r <= bot; r++) out.push_back(matrix[r][right]);
        if (top < bot)
            for (int c = right - 1; c >= left; c--) out.push_back(matrix[bot][c]);
        if (left < right)
            for (int r = bot - 1; r > top; r--) out.push_back(matrix[r][left]);
        top++, bot--, left++, right--;
    }
    return out;
}
