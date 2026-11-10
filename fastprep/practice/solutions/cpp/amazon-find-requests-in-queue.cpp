// Queue simulation with expiry buckets: each request is removed at most once. O(n + maxWait).
vector<int> findRequestsInQueue(vector<int>& wait) {
    int n = wait.size();
    if (n == 0) return {0};
    unordered_map<int, vector<int>> buckets;  // time -> requests that expire then
    for (int i = 0; i < n; i++) buckets[wait[i]].push_back(i);

    vector<bool> removed(n, false);
    int alive = n, front = 0;
    vector<int> res{alive};
    int served = front;  // request processed at time 0
    for (int t = 1;; t++) {
        // the request processed at t-1 leaves the queue now
        if (!removed[served]) {
            removed[served] = true;
            alive--;
        }
        // requests whose waiting time has run out leave too
        auto it = buckets.find(t);
        if (it != buckets.end()) {
            for (int i : it->second) {
                if (!removed[i]) {
                    removed[i] = true;
                    alive--;
                }
            }
        }
        res.push_back(alive);
        if (alive == 0) break;
        while (removed[front]) front++;
        served = front;
    }
    return res;
}
