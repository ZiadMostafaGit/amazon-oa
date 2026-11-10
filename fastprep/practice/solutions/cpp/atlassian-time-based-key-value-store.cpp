// Per-key timestamp-sorted list; each get binary-searches the greatest timestamp <= the query. O(log n) per get.
vector<string> runTimeMap(vector<string>& operations, vector<string>& keys, vector<string>& values, vector<int>& timestamps) {
    unordered_map<string, vector<pair<int, string>>> store;   // key -> (timestamp, value), sorted
    vector<string> output;
    auto byTime = [](int t, const pair<int, string>& e) { return t < e.first; };
    // like Python's zip, stop at the shortest input
    size_t n = min({operations.size(), keys.size(), values.size(), timestamps.size()});
    for (size_t i = 0; i < n; i++) {
        int stamp = timestamps[i];
        if (operations[i] == "set") {
            auto& list = store[keys[i]];
            auto pos = upper_bound(list.begin(), list.end(), stamp, byTime);
            list.insert(pos, {stamp, values[i]});
            output.push_back("null");
        } else {
            auto found = store.find(keys[i]);
            if (found == store.end()) { output.push_back(""); continue; }
            auto& list = found->second;
            auto pos = upper_bound(list.begin(), list.end(), stamp, byTime);
            output.push_back(pos == list.begin() ? "" : prev(pos)->second);
        }
    }
    return output;
}
