// Greedy with a min-heap: repeatedly merge the two shortest ropes (Huffman). O(n log n).
long long minimumRopeConnectionCost(vector<int>& ropes) {
    priority_queue<long long, vector<long long>, greater<>> heap(ropes.begin(), ropes.end());
    long long total = 0;
    while (heap.size() > 1) {
        long long a = heap.top(); heap.pop();
        long long b = heap.top(); heap.pop();
        total += a + b;
        heap.push(a + b);
    }
    return total;
}
