// Count, then keep a min-heap of size k keyed by (frequency, -value): the top is the weakest of the current top k. O(n log k).
vector<int> solveTopKFrequentElements(vector<int>& nums, int k) {
    unordered_map<int, int> freq;
    for (int v : nums) freq[v]++;
    priority_queue<pair<int, int>, vector<pair<int, int>>, greater<>> heap;   // (frequency, -value)
    for (auto [v, f] : freq) {
        pair<int, int> item = {f, -v};
        if ((int)heap.size() < k) heap.push(item);
        else if (k > 0 && item > heap.top()) { heap.pop(); heap.push(item); }
    }
    vector<int> result;
    while (!heap.empty()) { result.push_back(-heap.top().second); heap.pop(); }
    reverse(result.begin(), result.end());   // strongest first
    return result;
}
