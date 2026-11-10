// Two heaps: a max-heap for the lower half and a min-heap for the upper half; the median sits at their tops. O(log n) per add.
vector<double> processMedianOperations(vector<vector<string>>& operations) {
    priority_queue<long long> low;                                  // smaller half
    priority_queue<long long, vector<long long>, greater<>> high;   // larger half
    vector<double> out;
    for (auto& op : operations) {
        if (op[0] == "add") {
            low.push(stoll(op[1]));
            high.push(low.top()); low.pop();
            if (high.size() > low.size()) { low.push(high.top()); high.pop(); }
        } else {
            if (low.size() > high.size()) out.push_back(low.top());
            else out.push_back((low.top() + high.top()) / 2.0);
        }
    }
    return out;
}
