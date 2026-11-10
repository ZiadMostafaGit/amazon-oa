// Build the boss -> reports tree, order nodes from the root with a stack, then sum subtree sizes in reverse order. O(n).
vector<int> countSubordinates(vector<int>& bosses) {
    int n = bosses.size() + 1;
    vector<vector<int>> children(n + 1);
    for (int i = 0; i < (int)bosses.size(); i++) children[bosses[i]].push_back(i + 2);

    vector<int> order, stack{1};
    while (!stack.empty()) {
        int node = stack.back();
        stack.pop_back();
        order.push_back(node);
        for (int c : children[node]) stack.push_back(c);
    }

    vector<int> counts(n + 1, 0);
    for (int i = order.size() - 1; i >= 0; i--) {
        int node = order[i];
        for (int c : children[node]) counts[node] += counts[c] + 1;
    }
    return vector<int>(counts.begin() + 1, counts.end());
}
