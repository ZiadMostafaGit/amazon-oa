// Call stack: the top is the running function; charge it the time since the last event. O(logs).
vector<int> getTotalExecutionTime(int n, vector<string>& logs) {
    vector<int> res(max(n, 0), 0);
    vector<int> stack;
    int prev = 0;   // start of the next uncharged second
    for (const string& log : logs) {
        size_t a = log.find(':'), b = log.find(':', a + 1);
        int fid = stoi(log.substr(0, a));
        string kind = log.substr(a + 1, b - a - 1);
        int ts = stoi(log.substr(b + 1));
        if (kind == "start") {
            if (!stack.empty()) res[stack.back()] += ts - prev;
            stack.push_back(fid);
            prev = ts;
        } else {
            res[stack.back()] += ts - prev + 1;
            stack.pop_back();
            prev = ts + 1;
        }
    }
    return res;
}
