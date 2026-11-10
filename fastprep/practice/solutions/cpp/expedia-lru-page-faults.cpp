// LRU cache: a list in recency order (front = least recent) plus a map from page to its list node. O(n).
int lruFaults(vector<int>& pages, int capacity) {
    if (capacity <= 0) return (int)pages.size();
    list<int> order;                                   // front is the LRU page, back the MRU page
    unordered_map<int, list<int>::iterator> where;
    int faults = 0;
    for (int p : pages) {
        auto it = where.find(p);
        if (it != where.end()) {
            order.splice(order.end(), order, it->second);   // move to MRU position
            continue;
        }
        faults++;
        if ((int)where.size() == capacity) {
            where.erase(order.front());
            order.pop_front();
        }
        order.push_back(p);
        where[p] = prev(order.end());
    }
    return faults;
}
