// Sort + two-pointer window: keep the longest window with max <= capacity * min; remove everything else. O(n log n).
int getMinimumBoxes(vector<int>& boxes, int capacity) {
    vector<long long> b(boxes.begin(), boxes.end());
    sort(b.begin(), b.end());
    int n = b.size(), best = 0, left = 0;
    for (int right = 0; right < n; right++) {
        while (b[right] > capacity * b[left]) left++;
        best = max(best, right - left + 1);
    }
    return n - best;
}
