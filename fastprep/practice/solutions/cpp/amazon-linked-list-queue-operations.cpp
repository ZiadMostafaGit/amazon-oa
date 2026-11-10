// Simulate the queue on a linked list (std::list): enqueue at the tail, dequeue at the head, unlink nodes for delete and dedupe. O(n) per delete or dedupe.
vector<int> processLinkedQueue(vector<string>& operations, vector<int>& values) {
    list<int> queue;
    vector<int> out;
    size_t n = min(operations.size(), values.size());
    for (size_t i = 0; i < n; i++) {
        const string& op = operations[i];
        int v = values[i];
        if (op == "enqueue") {
            queue.push_back(v);
        } else if (op == "dequeue") {
            if (queue.empty()) continue;
            out.push_back(queue.front());
            queue.pop_front();
        } else if (op == "delete") {
            auto it = find(queue.begin(), queue.end(), v);   // first match only
            if (it != queue.end()) queue.erase(it);
        } else if (op == "removeAllDuplicates") {
            unordered_set<int> seen;
            for (auto it = queue.begin(); it != queue.end();) {
                if (!seen.insert(*it).second) it = queue.erase(it);
                else ++it;
            }
        }
    }
    return out;
}
