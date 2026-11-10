// Direct simulation: linear scan for the leftmost run of x free units, with a map from allocation id to (start, length). O(q * n).
vector<int> processMemoryQueries(vector<int>& memory, vector<vector<int>>& queries) {
    int n = memory.size();
    vector<int> mem = memory;
    unordered_map<int, pair<int, int>> owner;  // allocation id -> (start, length)
    int nextId = 1;
    vector<int> out;
    for (auto& q : queries) {
        int op = q[0], arg = q[1];
        if (op == 0) {
            int x = arg, start = -1, run = 0;
            for (int i = 0; i < n; i++) {
                if (mem[i] == 0) {
                    if (++run == x) {
                        start = i - x + 1;
                        break;
                    }
                } else {
                    run = 0;
                }
            }
            if (start == -1) {
                out.push_back(-1);
            } else {
                fill(mem.begin() + start, mem.begin() + start + x, 1);
                owner[nextId++] = {start, x};
                out.push_back(start);
            }
        } else {
            auto it = owner.find(arg);
            if (it == owner.end()) {
                out.push_back(-1);
            } else {
                auto [s, len] = it->second;
                owner.erase(it);
                fill(mem.begin() + s, mem.begin() + s + len, 0);
                out.push_back(len);
            }
        }
    }
    return out;
}
