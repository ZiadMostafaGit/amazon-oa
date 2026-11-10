// Event simulation with two FIFO queues, jumping over idle gaps to the next arrival. O(n).
vector<int> serviceTimes(vector<int>& arrivalTimes, vector<int>& directions) {
    int n = arrivalTimes.size();
    vector<int> result(n, 0);
    deque<int> queues[2];
    int p = 0, served = 0, lastDir = -1;   // -1: the intersection was idle last second
    long long t = 0;
    while (served < n) {
        while (p < n && arrivalTimes[p] <= t) queues[directions[p]].push_back(p++);
        if (queues[0].empty() && queues[1].empty()) {
            t = arrivalTimes[p];
            lastDir = -1;
            continue;
        }
        int d;
        if (queues[0].empty()) d = 1;
        else if (queues[1].empty()) d = 0;
        else if (lastDir != -1) d = lastDir;
        else d = 1;
        int idx = queues[d].front();
        queues[d].pop_front();
        result[idx] = t;
        served++;
        lastDir = d;
        t++;
    }
    return result;
}
