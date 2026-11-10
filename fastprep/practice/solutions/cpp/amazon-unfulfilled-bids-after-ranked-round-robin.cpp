// Group bids by amount (highest first); within a group, hand out one unit per bid round-robin by placement time. O(n log n + inventory).
vector<int> findUnfulfilledBids(vector<vector<int>>& bids, int totalInventory) {
    map<int, vector<array<int, 3>>, greater<int>> groups;  // amount -> (placed, cid, qty)
    for (auto& b : bids) groups[b[1]].push_back({b[3], b[0], b[2]});

    long long remaining = totalInventory;
    vector<int> unfulfilled;
    for (auto& [amount, group] : groups) {
        sort(group.begin(), group.end());
        deque<pair<int, int>> q;  // (cid, units still needed)
        for (auto& g : group) q.push_back({g[1], g[2]});
        while (!q.empty() && remaining > 0) {
            auto [cid, need] = q.front();
            q.pop_front();
            remaining--;
            if (--need > 0) q.push_back({cid, need});
        }
        for (auto& [cid, need] : q)
            if (need > 0) unfulfilled.push_back(cid);
    }
    sort(unfulfilled.begin(), unfulfilled.end());
    return unfulfilled;
}
