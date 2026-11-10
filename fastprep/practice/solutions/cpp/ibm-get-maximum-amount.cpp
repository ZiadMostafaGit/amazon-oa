// Greedy with a max-heap: always sell from the type with the largest remaining count. O((n + m) log n).
long long getMaximumAmount(vector<int>& quantity, int m) {
    priority_queue<long long> heap;
    for (int q : quantity)
        if (q > 0) heap.push(q);
    long long total = 0;
    for (int k = 0; k < m && !heap.empty(); k++) {
        long long top = heap.top();
        heap.pop();
        total += top;
        if (top - 1 > 0) heap.push(top - 1);
    }
    return total;
}
