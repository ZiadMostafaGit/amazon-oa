// Parse the level-order array into child links, then per level: cousin sum = level sum - sibling-group sum. O(n).
vector<string> replaceValueInTree(vector<string>& levelOrder) {
    vector<string> result = levelOrder;
    int n = levelOrder.size();
    if (n == 0 || levelOrder[0] == "null") return result;

    vector<long long> val(n, 0);
    vector<vector<int>> kids(n);
    val[0] = stoll(levelOrder[0]);
    queue<int> q;
    q.push(0);
    int i = 1;
    while (!q.empty() && i < n) {
        int node = q.front();
        q.pop();
        for (int s = 0; s < 2 && i < n; s++, i++) {
            if (levelOrder[i] == "null") continue;
            val[i] = stoll(levelOrder[i]);
            kids[node].push_back(i);
            q.push(i);
        }
    }

    result[0] = "0";
    vector<int> level{0};
    while (true) {
        vector<int> nxt;
        for (int node : level) nxt.insert(nxt.end(), kids[node].begin(), kids[node].end());
        if (nxt.empty()) break;
        long long total = 0;
        for (int c : nxt) total += val[c];
        for (int node : level) {
            long long group = 0;
            for (int c : kids[node]) group += val[c];
            for (int c : kids[node]) result[c] = to_string(total - group);
        }
        level = move(nxt);
    }
    return result;
}
