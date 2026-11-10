// Each stack entry stores (value, minimum of the stack up to and including it). O(1) per operation.
vector<int> runMinStack(vector<string>& operations, vector<int>& values) {
    vector<pair<int, int>> st;   // (value, running minimum)
    vector<int> out;
    for (size_t i = 0; i < min(operations.size(), values.size()); i++) {
        const string& op = operations[i];
        int v = values[i];
        if (op == "push") st.push_back({v, st.empty() ? v : min(v, st.back().second)});
        else if (op == "pop") st.pop_back();
        else if (op == "top") out.push_back(st.back().first);
        else out.push_back(st.back().second);
    }
    return out;
}
