// Preorder (children in increasing order) plus subtree sizes; the k-th node of a command chain is order[pos[start] + k - 1]. O(n log n + q).
vector<int> chainOfCommand(vector<int>& parent, vector<vector<int>>& queries) {
    int n = parent.size();
    vector<vector<int>> children(n + 1);
    int root = 1;
    for (int i = 0; i < n; i++) {
        if (parent[i] == -1) root = i + 1;
        else children[parent[i]].push_back(i + 1);
    }
    for (auto& c : children) sort(c.begin(), c.end());

    vector<int> order, pos(n + 1, 0), size(n + 1, 1), stack{root};
    while (!stack.empty()) {
        int node = stack.back();
        stack.pop_back();
        pos[node] = order.size();
        order.push_back(node);
        for (auto it = children[node].rbegin(); it != children[node].rend(); ++it) stack.push_back(*it);
    }
    for (int idx = (int)order.size() - 1; idx > 0; idx--) {
        int node = order[idx];
        if (parent[node - 1] != -1) size[parent[node - 1]] += size[node];
    }

    vector<int> res;
    for (auto& q : queries) {
        int start = q[0], k = q[1];
        res.push_back(k < 1 || k > size[start] ? -1 : order[pos[start] + k - 1]);
    }
    return res;
}
