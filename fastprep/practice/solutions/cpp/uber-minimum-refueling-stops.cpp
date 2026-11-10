// Greedy with a max-heap of passed stations' fuel: whenever stuck, refuel from the largest one passed. O(n log n).
int minRefuelStops(int target, int startFuel, vector<vector<int>>& stations) {
    vector<vector<int>> st = stations;
    stable_sort(st.begin(), st.end(), [](auto& a, auto& b) { return a[0] < b[0]; });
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
