// LRU cache: a list keeps keys in recency order (front = oldest) and a hash map points at each key's node. O(1) per operation.
vector<string> solve(int capacity, vector<vector<int>>& operations) {
    list<pair<int, int>> order;   // (key, value), least recently used first
    unordered_map<int, list<pair<int, int>>::iterator> where;
    vector<string> out;
    for (auto& op : operations) {
        int key = op[1];
        auto it = where.find(key);
        if (op[0] == 1) {
            if (it == where.end()) { out.push_back("-1"); continue; }
            order.splice(order.end(), order, it->second);   // mark as most recent
            out.push_back(to_string(it->second->second));
        } else {
            if (it != where.end()) {
                it->second->second = op[2];
                order.splice(order.end(), order, it->second);
            } else {
                order.push_back({key, op[2]});
                where[key] = prev(order.end());
                if ((int)order.size() > capacity) {
                    where.erase(order.front().first);
                    order.pop_front();
                }
            }
            out.push_back("null");
        }
    }
    return out;
}
