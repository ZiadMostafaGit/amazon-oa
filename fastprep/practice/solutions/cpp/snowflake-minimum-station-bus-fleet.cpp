// Greedy by departure time with a per-station min-heap of times when idle buses became free there. O(n log n).
int minimumBuses(vector<vector<string>>& trips) {
    vector<tuple<long long, long long, string, string>> parsed;   // (departure, arrival, origin, destination)
    for (auto& t : trips) parsed.push_back({stoll(t[2]), stoll(t[3]), t[0], t[1]});
    stable_sort(parsed.begin(), parsed.end(), [](auto& a, auto& b) {
        return make_pair(get<0>(a), get<1>(a)) < make_pair(get<0>(b), get<1>(b));
    });

    unordered_map<string, priority_queue<long long, vector<long long>, greater<>>> idle;
    int buses = 0;
    for (auto& [dep, arr, origin, dest] : parsed) {
        auto& heap = idle[origin];
        if (!heap.empty() && heap.top() <= dep) heap.pop();
        else buses++;
        idle[dest].push(arr);
    }
    return buses;
}
