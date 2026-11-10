// Min-heap of the climbs given ropes; when it overflows, pay the smallest climb with sandbags. O(n log r).
int furthestBuilding(vector<int>& heights, int sandbags, int ropes) {
    priority_queue<long long, vector<long long>, greater<long long>> heap;
    long long bags = sandbags;
    for (int i = 0; i + 1 < (int)heights.size(); i++) {
        long long d = (long long)heights[i + 1] - heights[i];
        if (d <= 0) continue;
        heap.push(d);
        if ((long long)heap.size() > ropes) {
            bags -= heap.top();
            heap.pop();
            if (bags < 0) return i;
        }
    }
    return (int)heights.size() - 1;
}
