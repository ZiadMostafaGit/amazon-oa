// Kahn's algorithm with a min-heap so the smallest available course is always taken next. O((n + m) log n).
vector<int> findOrder(int numCourses, vector<vector<int>>& prerequisites) {
    vector<vector<int>> adj(max(numCourses, 0));
    vector<int> indeg(max(numCourses, 0), 0);
    auto at = [numCourses](int x) { return x < 0 ? x + numCourses : x; };   // negative ids count from the end, as in the reference
    for (auto& p : prerequisites) {
        adj[at(p[1])].push_back(at(p[0]));
        indeg[at(p[0])]++;
    }
    priority_queue<int, vector<int>, greater<int>> ready;
    for (int c = 0; c < numCourses; c++)
        if (indeg[c] == 0) ready.push(c);
    vector<int> order;
    while (!ready.empty()) {
        int u = ready.top();
        ready.pop();
        order.push_back(u);
        for (int v : adj[u])
            if (--indeg[v] == 0) ready.push(v);
    }
    return (int)order.size() == numCourses ? order : vector<int>{};
}
