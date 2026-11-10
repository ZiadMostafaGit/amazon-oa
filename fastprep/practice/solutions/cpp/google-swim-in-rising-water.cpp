// Min-heap keyed by the highest cell on the path so far (a minimax Dijkstra); the first pop of the corner is the answer. O(N^2 log N).
int swimInWater(vector<vector<int>>& grid) {
    int rows = grid.size(), cols = grid[0].size();
    vector<vector<bool>> seen(rows, vector<bool>(cols, false));
    priority_queue<tuple<int, int, int>, vector<tuple<int, int, int>>, greater<>> heap;
    heap.push({grid[0][0], 0, 0});
    seen[0][0] = true;
    const int DR[] = {1, -1, 0, 0}, DC[] = {0, 0, 1, -1};
    while (!heap.empty()) {
        auto [cost, r, c] = heap.top();
        heap.pop();
        if (r == rows - 1 && c == cols - 1) return cost;
        for (int d = 0; d < 4; d++) {
            int nr = r + DR[d], nc = c + DC[d];
            if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || seen[nr][nc]) continue;
            seen[nr][nc] = true;
            heap.push({max(cost, grid[nr][nc]), nr, nc});
        }
    }
    return -1;
}
