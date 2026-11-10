// Lazy increments: lazy[k] is added to every element at or below k and handed down on pop; a running sum gives O(1) per operation.
vector<long long> processAddingStack(vector<string>& operations) {
    vector<long long> vals, lazy, out;
    long long total = 0;
    for (const string& op : operations) {
        istringstream in(op);
        string cmd;
        in >> cmd;
        if (cmd == "push") {
            long long v;
            in >> v;
            vals.push_back(v);
            lazy.push_back(0);
            total += v;
        } else if (cmd == "pop") {
            size_t k = vals.size() - 1;
            total -= vals[k] + lazy[k];
            if (k > 0) lazy[k - 1] += lazy[k];
            vals.pop_back();
            lazy.pop_back();
        } else {   // inc i v: add v to the bottom i elements
            long long i, v;
            in >> i >> v;
            if (i > 0) {
                total += i * v;
                lazy[i - 1] += v;
            }
        }
        out.push_back(total);
    }
    return out;
}
