// Bottom-up: best[c] = triangle[r][c] + min(best[c], best[c+1]) using the row below. O(n^2) time, O(n) space.
int minimumTrianglePath(vector<vector<int>>& triangle) {
    vector<int> best(triangle.back());
    for (int r = (int)triangle.size() - 2; r >= 0; r--)
        for (int c = 0; c <= r; c++)
            best[c] = triangle[r][c] + min(best[c], best[c + 1]);
    return best[0];
}
