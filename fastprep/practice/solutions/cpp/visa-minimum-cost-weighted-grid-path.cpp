// Dijkstra over grid cells, paying each cell's weight on entry; -1 cells are walls. O(RC log RC).
long long minimumWeightedGridPathCost(vector<vector<int>>& grid) {
    int rows = grid.size(), cols = rows ? grid[0].size() : 0;
    if (rows == 0 || cols == 0) return -1;
    if (grid[0][0] == -1 || grid[rows - 1][cols - 1] == -1) return -1;

    const long long INF = LLONG_MAX;
    vector<vector<long long>> dist(rows, vector<long long>(cols, INF));
    dist[0][0] = grid[0][0];
    priority_queue<tuple<long long, int, int>, vector<tuple<long long, int, int>>, greater<>> heap;
    heap.push({grid[0][0], 0, 0});
    const int DR[] = {-1, 1, 0, 0}, DC[] = {0, 0, -1, 1};
    while (!heap.empty()) {
        auto [d, r, c] = heap.top();
        heap.pop();
        if (d > dist[r][c]) continue;
        if (r == rows - 1 && c == cols - 1) return d;
        for (int k = 0; k < 4; k++) {
            int nr = r + DR[k], nc = c + DC[k];
            if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || grid[nr][nc] == -1) continue;
            long long nd = d + grid[nr][nc];
            if (nd < dist[nr][nc]) {
                dist[nr][nc] = nd;
                heap.push({nd, nr, nc});
            }
        }
    }
    return -1;
}
