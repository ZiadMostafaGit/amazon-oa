// Multi-source BFS from every DashMart; a query on a blocked cell takes one manual step to its best open neighbour. O(rows * cols + q).
vector<int> closestDashMart(vector<vector<char>>& city, vector<vector<int>>& locations) {
    int rows = city.size(), cols = rows ? city[0].size() : 0;
    const int INF = INT_MAX;
    vector<vector<int>> dist(rows, vector<int>(cols, INF));
    queue<pair<int, int>> q;
    for (int r = 0; r < rows; r++)
        for (int c = 0; c < cols; c++)
            if (city[r][c] == 'D') { dist[r][c] = 0; q.push({r, c}); }

    const int DR[] = {-1, 1, 0, 0}, DC[] = {0, 0, -1, 1};
    auto open = [&](int r, int c) { return r >= 0 && r < rows && c >= 0 && c < cols && city[r][c] != 'X'; };
    while (!q.empty()) {
        auto [r, c] = q.front();
        q.pop();
        int d = dist[r][c] + 1;
        for (int k = 0; k < 4; k++) {
            int nr = r + DR[k], nc = c + DC[k];
            if (open(nr, nc) && dist[nr][nc] > d) { dist[nr][nc] = d; q.push({nr, nc}); }
        }
    }

    vector<int> out;
    for (auto& loc : locations) {
        int r = loc[0], c = loc[1];
        if (r < 0 || r >= rows || c < 0 || c >= cols) { out.push_back(-1); continue; }
        if (city[r][c] != 'X') { out.push_back(dist[r][c] == INF ? -1 : dist[r][c]); continue; }
        int best = INF;
        for (int k = 0; k < 4; k++) {
            int nr = r + DR[k], nc = c + DC[k];
            if (open(nr, nc) && dist[nr][nc] != INF) best = min(best, dist[nr][nc] + 1);
        }
        out.push_back(best == INF ? -1 : best);
    }
    return out;
}
