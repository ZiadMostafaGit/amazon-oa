// Monotonic stacks give the previous and next strictly smaller days; pick the closer one, ties going to the earlier day. O(n + q).
vector<int> predictAnswer(vector<int>& stockData, vector<int>& queries) {
    int n = stockData.size();
    vector<int> prev(n, -1), nxt(n, -1), stack;
    for (int i = 0; i < n; i++) {
        while (!stack.empty() && stockData[stack.back()] >= stockData[i]) stack.pop_back();
        prev[i] = stack.empty() ? -1 : stack.back();
        stack.push_back(i);
    }
    stack.clear();
    for (int i = n - 1; i >= 0; i--) {
        while (!stack.empty() && stockData[stack.back()] >= stockData[i]) stack.pop_back();
        nxt[i] = stack.empty() ? -1 : stack.back();
        stack.push_back(i);
    }

    vector<int> out;
    for (int q : queries) {
        if (q < 1 || q > n) { out.push_back(-1); continue; }   // no such day
        int i = q - 1, p = prev[i], f = nxt[i];
        if (p == -1 && f == -1) out.push_back(-1);
        else if (p == -1) out.push_back(f + 1);
        else if (f == -1) out.push_back(p + 1);
        else out.push_back(i - p <= f - i ? p + 1 : f + 1);   // tie -> the earlier day
    }
    return out;
}
