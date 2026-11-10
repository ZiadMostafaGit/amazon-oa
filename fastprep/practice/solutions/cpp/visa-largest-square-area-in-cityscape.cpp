// Largest rectangle in a histogram, except a rectangle of height h and width w holds a square of side min(h, w). O(n).
int largetstSquareArea(vector<int>& cityline) {
    vector<int> h = cityline;
    h.push_back(0);   // sentinel flushes the stack
    vector<int> stack;   // indices with increasing heights
    long long best = 0;
    for (int i = 0; i < (int)h.size(); i++) {
        while (!stack.empty() && h[stack.back()] >= h[i]) {
            int j = stack.back();
            stack.pop_back();
            int left = stack.empty() ? 0 : stack.back() + 1;
            long long side = min(h[j], i - left);
            best = max(best, side * side);
        }
        stack.push_back(i);
    }
    return best;
}
