// Greedy with a max-heap: each day eat half of the heaviest chocolate; stop early once nothing can shrink. O((n + d) log n).
int findMinWeight(vector<int>& weights, int d) {
    priority_queue<long long> heap(weights.begin(), weights.end());
    long long total = accumulate(weights.begin(), weights.end(), 0LL);
    for (int day = 0; day < d; day++) {
        long long top = heap.top();
        long long eaten = top / 2;
        if (eaten == 0) break;
        total -= eaten;
        heap.pop();
        heap.push(top - eaten);
    }
    return total;
}
