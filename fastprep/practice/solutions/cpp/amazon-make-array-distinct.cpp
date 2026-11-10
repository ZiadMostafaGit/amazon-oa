// Sweep values upward with a max-heap of costs: the priciest item keeps the current value, the rest pay one increment each. O(n log n).
int makeArrayDistinct(vector<int>& size, vector<int>& cost) {
    int n = min(size.size(), cost.size());
    vector<pair<long long, long long>> items;
    for (int i = 0; i < n; i++) items.push_back({size[i], cost[i]});
    sort(items.begin(), items.end());
    priority_queue<long long> heap;
    long long pending = 0;  // sum of costs currently waiting in the heap
    long long total = 0;
    int i = 0;
    long long v = n ? items[0].first : 0;
    while (i < n || !heap.empty()) {
        if (heap.empty() && i < n && items[i].first > v) v = items[i].first;
        while (i < n && items[i].first == v) {
            heap.push(items[i].second);
            pending += items[i].second;
            i++;
        }
        if (!heap.empty()) {
            pending -= heap.top();  // the priciest item stays at value v
            heap.pop();
        }
        total += pending;  // everyone else moves up by one
        v++;
    }
    return total;
}
