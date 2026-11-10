// Subtree sizes bottom-up (reverse of a DFS order), then count nodes whose children all have equal sizes. O(n).
int solution(vector<vector<int>>& subtrees) {
    int n = subtrees.size();
    if (n == 0) return 0;
    vector<int> size(n, 1), order, stack{0};
    while (!stack.empty()) {
        int node = stack.back();
        stack.pop_back();
        order.push_back(node);
        for (int c : subtrees[node]) stack.push_back(c);
    }
    for (int i = order.size() - 1; i >= 0; i--) {
        int node = order[i];
        for (int c : subtrees[node]) size[node] += size[c];
    }
    int count = 0;
    for (int node = 0; node < n; node++) {
        const auto& kids = subtrees[node];
        bool balanced = true;
        for (int c : kids)
            if (size[c] != size[kids[0]]) { balanced = false; break; }
        if (balanced) count++;
    }
    return count;
}
