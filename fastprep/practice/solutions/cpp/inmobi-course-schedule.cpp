// Kahn's topological sort over courses 1..n: schedulable iff every course leaves the queue. O(n + m).
bool canFinish(int numCourses, vector<vector<int>>& prerequisites) {
    int size = max(numCourses + 1, 0);
    vector<vector<int>> graph(size);
    vector<int> indegree(size, 0);
    for (auto& p : prerequisites) {
        graph[p[1]].push_back(p[0]);
        indegree[p[0]]++;
    }
    queue<int> q;
    for (int c = 1; c <= numCourses; c++)
        if (indegree[c] == 0) q.push(c);
    int done = 0;
    while (!q.empty()) {
        int u = q.front();
        q.pop();
        done++;
        for (int v : graph[u])
            if (--indegree[v] == 0) q.push(v);
    }
    return done == numCourses;
}
