// Drive as far as fuel allows; when stuck, retroactively take the biggest station passed (max-heap). O(n log n).
int minRefuelStops(int target, int startFuel, vector<vector<int>>& stations) {
    vector<vector<int>> st = stations;
    sort(st.begin(), st.end());
    priority_queue<long long> heap;
    long long fuel = startFuel;
    int stops = 0;
    size_t i = 0;
    while (fuel < target) {
        while (i < st.size() && st[i][0] <= fuel) heap.push(st[i++][1]);
        if (heap.empty()) return -1;
        fuel += heap.top();
        heap.pop();
        stops++;
    }
    return stops;
}
