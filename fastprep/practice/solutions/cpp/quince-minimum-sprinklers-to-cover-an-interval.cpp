// Jump-game greedy: best reach from each left edge, then the fewest jumps that cover [0, n]. O(n).
int minSprinklers(int n, vector<int>& ranges) {
    vector<int> far(n + 1, 0);
    for (int i = 0; i < (int)ranges.size(); i++) {
        int left = max(0, i - ranges[i]);
        int right = min(n, i + ranges[i]);
        if (left <= n) far[left] = max(far[left], right);
    }
    int count = 0, end = 0, farthest = 0, i = 0;
    while (end < n) {
        while (i <= end) farthest = max(farthest, far[i++]);
        if (farthest <= end) return -1;
        end = farthest;
        count++;
    }
    return count;
}
