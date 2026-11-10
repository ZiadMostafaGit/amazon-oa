// Multi-source BFS gives each cell's distance to the nearest thief; a max-min (widest path) Dijkstra then finds the safest route. O(n^2 log n).
int solve(vector<vector<int>>& grid) {
    int n = grid.size();
    vector<vector<int>> dist(n, vector<int>(n, -1));
    queue<pair<int, int>> q;
    for (int i = 0; i < n; i++)
        for (int j = 0; j < n; j++)
            if (grid[i][j] == 1) { dist[i][j] = 0; q.push({i, j}); }
    if (q.empty()) return 2 * (n - 1);
    const int DX[] = {1, -1, 0, 0}, DY[] = {0, 0, 1, -1};
    while (!q.empty()) {
        auto [x, y] = q.front();
        q.pop();
        for (int d = 0; d < 4; d++) {
            int nx = x + DX[d], ny = y + DY[d];
            if (nx >= 0 && nx < n && ny >= 0 && ny < n && dist[nx][ny] == -1) {
                dist[nx][ny] = dist[x][y] + 1;
                q.push({nx, ny});
            }
        }
    }

    if (n == 1) return dist[0][0];
    vector<vector<int>> best(n, vector<int>(n, -1));
    best[0][0] = dist[0][0];
    priority_queue<tuple<int, int, int>> pq;          // max-heap on the path's safeness
    pq.push({dist[0][0], 0, 0});
    while (!pq.empty()) {
        auto [v, x, y] = pq.top();
        pq.pop();
        if (v < best[x][y]) continue;
        if (x == n - 1 && y == n - 1) return v;
        for (int d = 0; d < 4; d++) {
            int nx = x + DX[d], ny = y + DY[d];
            if (nx < 0 || nx >= n || ny < 0 || ny >= n) continue;
            int nv = min(v, dist[nx][ny]);
            if (nv > best[nx][ny]) {
                best[nx][ny] = nv;
                pq.push({nv, nx, ny});
            }
        }
    }
    return 0;
}
