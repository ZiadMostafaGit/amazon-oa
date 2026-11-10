// Decode the BFS array (-1001 = missing) into child links, then post-order DP on each node's best downward gain. O(n).
int maxPathSum(vector<int>& levelOrder) {
    const int MISSING = -1001;
    int n = levelOrder.size();
    vector<int> val{levelOrder[0]}, left{-1}, right{-1};
    vector<int> queue{0};
    size_t head = 0;
    int i = 1;
    auto attach = [&](int& slot) {
        int v = levelOrder[i++];
        if (v == MISSING) return;
        val.push_back(v);
        left.push_back(-1);
        right.push_back(-1);
        slot = val.size() - 1;
        queue.push_back(slot);
    };
    while (head < queue.size() && i < n) {
        int cur = queue[head++];
        int l = -1, r = -1;
        if (i < n) attach(l);
        if (i < n) attach(r);
        left[cur] = l;
        right[cur] = r;
    }

    vector<long long> gain(val.size(), 0);
    long long best = LLONG_MIN;
    vector<pair<int, bool>> stack{{0, false}};
    while (!stack.empty()) {
        auto [node, expanded] = stack.back();
        stack.pop_back();
        if (!expanded) {
            stack.push_back({node, true});
            if (left[node] != -1) stack.push_back({left[node], false});
            if (right[node] != -1) stack.push_back({right[node], false});
        } else {
            long long gl = left[node] != -1 ? max(0LL, gain[left[node]]) : 0;
            long long gr = right[node] != -1 ? max(0LL, gain[right[node]]) : 0;
            best = max(best, val[node] + gl + gr);
            gain[node] = val[node] + max(gl, gr);
        }
    }
    return (int)best;
}
