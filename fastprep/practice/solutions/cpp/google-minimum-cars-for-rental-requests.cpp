// Sort by pickup; a min-heap of returning cars frees them up and a min-heap of free ids reuses the smallest. O(n log n).
vector<string> solve(vector<vector<int>>& requests) {
    vector<vector<int>> order = requests;
    sort(order.begin(), order.end(), [](auto& a, auto& b) {
        return make_tuple(a[1], a[2], a[0]) < make_tuple(b[1], b[2], b[0]);
    });
    priority_queue<int, vector<int>, greater<>> freeCars;                               // ids available now
    priority_queue<pair<int, int>, vector<pair<int, int>>, greater<>> busy;             // (return time, car id)
    vector<vector<int>> cars;                                                           // per car, request ids in order

    for (auto& r : order) {
        int rid = r[0], pickup = r[1], ret = r[2];
        if (ret <= pickup) {   // empty interval: goes to car 0, availability unchanged
            if (cars.empty()) { cars.push_back({}); freeCars.push(0); }
            cars[0].push_back(rid);
            continue;
        }
        while (!busy.empty() && busy.top().first <= pickup) {
            freeCars.push(busy.top().second);
            busy.pop();
        }
        int car;
        if (!freeCars.empty()) { car = freeCars.top(); freeCars.pop(); }
        else { car = cars.size(); cars.push_back({}); }
        cars[car].push_back(rid);
        busy.push({ret, car});
    }

    vector<string> out;
    for (size_t c = 0; c < cars.size(); c++) {
        string line = to_string(c) + ":";
        for (int id : cars[c]) line += " " + to_string(id);
        if (cars[c].empty()) line += " ";
        out.push_back(line);
    }
    return out;
}
