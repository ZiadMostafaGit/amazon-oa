// Greedy with a max-heap per query: give the heaviest remaining package to the largest capacity, which then halves. O(n log n) per query.
vector<int> canDeliverAllPackages(vector<vector<int>>& truckCapacities, vector<vector<int>>& packageWeights) {
    vector<int> results;
    for (size_t i = 0; i < packageWeights.size(); i++) {
        priority_queue<long long> heap;
        if (i < truckCapacities.size())
            for (int c : truckCapacities[i]) heap.push(c);
        vector<int> weights = packageWeights[i];
        sort(weights.rbegin(), weights.rend());
        int feasible = 1;
        for (int w : weights) {
            if (heap.empty() || heap.top() < w) { feasible = 0; break; }
            long long best = heap.top();
            heap.pop();
            heap.push(best / 2);
        }
        results.push_back(feasible);
    }
    return results;
}
