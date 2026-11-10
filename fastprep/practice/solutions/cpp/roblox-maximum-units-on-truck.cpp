// Greedy: sort box types by units per box, descending, and fill the truck from the richest type. O(n log n).
int maximumTruckUnits(vector<int>& boxes, vector<int>& unitsPerBox, int capacity) {
    vector<pair<int, int>> types;  // (units per box, box count)
    for (size_t i = 0; i < boxes.size() && i < unitsPerBox.size(); i++) types.push_back({unitsPerBox[i], boxes[i]});
    sort(types.rbegin(), types.rend());
    long long total = 0, cap = capacity;
    for (auto [units, count] : types) {
        if (cap <= 0) break;
        long long take = min<long long>(count, cap);
        total += take * units;
        cap -= take;
    }
    return total;
}
