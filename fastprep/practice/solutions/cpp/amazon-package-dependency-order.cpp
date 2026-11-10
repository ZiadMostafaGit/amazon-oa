// Iterative DFS from the target emitting packages in post-order (dependencies first); a grey node revisited means a cycle. O(V + E).
vector<string> packageInstallOrder(vector<vector<string>>& dependencies, string& target) {
    unordered_map<string, vector<string>> graph;
    for (auto& pair : dependencies) {
        if (pair.size() < 2) continue;
        graph[pair[0]].push_back(pair[1]);
        graph[pair[1]];                               // make sure the dependency exists as a node
    }
    if (!graph.count(target)) return {target};

    vector<string> order;
    unordered_map<string, int> state;                 // 0 = visiting, 1 = done
    vector<pair<string, size_t>> stack{{target, 0}};  // (package, index of next dependency to explore)
    state[target] = 0;
    while (!stack.empty()) {
        string node = stack.back().first;
        size_t idx = stack.back().second;
        const auto& deps = graph[node];
        if (idx < deps.size()) {
            stack.back().second++;
            const string& nxt = deps[idx];
            auto it = state.find(nxt);
            if (it != state.end() && it->second == 0) return {};   // cycle
            if (it == state.end()) {
                state[nxt] = 0;
                stack.push_back({nxt, 0});
            }
        } else {
            state[node] = 1;
            order.push_back(node);
            stack.pop_back();
        }
    }
    return order;
}
