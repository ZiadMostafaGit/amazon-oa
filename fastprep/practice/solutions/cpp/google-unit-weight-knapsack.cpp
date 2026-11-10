// Every item weighs 1, so greedily take the most valuable items first until capacity runs out. O(n log n).
long long maxValue(vector<int>& values, vector<int>& quantities, int capacity) {
    vector<pair<int, int>> items;
    for (size_t i = 0; i < min(values.size(), quantities.size()); i++) items.push_back({values[i], quantities[i]});
    sort(items.rbegin(), items.rend());
    long long total = 0, left = capacity;
    for (auto [v, q] : items) {
        if (left == 0) break;
        long long take = min<long long>(q, left);
        total += take * v;
        left -= take;
    }
    return total;
}
