// Staircase search from the top-right corner: each step drops a row or a column. O(rows + cols).
bool staircaseSearch(vector<vector<int>>& matrix, int target) {
    if (matrix.empty() || matrix[0].empty()) return false;
    int row = 0, col = (int)matrix[0].size() - 1;
    while (row < (int)matrix.size() && col >= 0) {
        int value = matrix[row][col];
        if (value == target) return true;
        if (value > target) col--;
        else row++;
    }
    return false;
}
