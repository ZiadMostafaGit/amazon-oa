// Single-server queue simulation: drain finished checks at each arrival, then admit or turn away. O(n).
vector<int> solution(vector<int>& times) {
    const int CHECK = 300, CAPACITY = 10;
    int n = times.size();
    vector<int> res(n, 0);
    deque<int> queue;
    long long freeTime = n == 0 ? 0 : times[0];
    for (int i = 0; i < n; i++) {
        int t = times[i];
        // completions at or before this arrival start the next waiting person
        while (!queue.empty() && freeTime <= t) {
            int head = queue.front();
            queue.pop_front();
            freeTime += CHECK;
            res[head] = freeTime;
        }
        if (queue.empty() && freeTime < t) freeTime = t;
        if ((int)queue.size() > CAPACITY) res[i] = t;  // turned away
        else queue.push_back(i);
    }
    while (!queue.empty()) {
        int head = queue.front();
        queue.pop_front();
        freeTime += CHECK;
        res[head] = freeTime;
    }
    return res;
}
