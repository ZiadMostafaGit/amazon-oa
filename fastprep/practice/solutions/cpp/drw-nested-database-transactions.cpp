// A stack of transaction layers over a committed store: GET looks from the newest layer down, COMMIT folds every layer in. O(depth) per GET.
vector<string> runDatabaseSimulator(vector<string>& operations) {
    unordered_map<string, string> store;
    vector<unordered_map<string, string>> stack;
    vector<string> out;
    for (const string& op : operations) {
        istringstream in(op);
        vector<string> parts;
        for (string w; in >> w;) parts.push_back(w);
        if (parts.empty()) continue;
        const string& cmd = parts[0];
        if (cmd == "BEGIN") {
            stack.emplace_back();
            out.push_back("OK");
        } else if (cmd == "SET") {
            if (stack.empty()) out.push_back("ERROR");
            else { stack.back()[parts[1]] = parts[2]; out.push_back("OK"); }
        } else if (cmd == "GET") {
            const string& k = parts[1];
            string res = "NOT_FOUND";
            bool found = false;
            for (auto it = stack.rbegin(); it != stack.rend() && !found; ++it) {
                auto f = it->find(k);
                if (f != it->end()) { res = f->second; found = true; }
            }
            if (!found) {
                auto f = store.find(k);
                if (f != store.end()) res = f->second;
            }
            out.push_back(res);
        } else if (cmd == "COUNT") {
            out.push_back(to_string(store.size()));
        } else if (cmd == "ROLLBACK") {
            if (stack.empty()) out.push_back("ERROR");
            else { stack.pop_back(); out.push_back("OK"); }
        } else if (cmd == "COMMIT") {
            if (stack.empty()) out.push_back("ERROR");
            else {
                for (auto& layer : stack)
                    for (auto& [k, v] : layer) store[k] = v;
                stack.clear();
                out.push_back("OK");
            }
        }
    }
    return out;
}
