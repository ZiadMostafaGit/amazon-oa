// Permute the sorted digits, skipping equal digits at the same depth, and keep valid HH:MM; output is chronological. O(4!).
vector<string> enumerateValidTimes(vector<int>& digits) {
    vector<int> d(digits);
    sort(d.begin(), d.end());
    vector<bool> used(d.size(), false);
    vector<int> cur;
    vector<string> out;

    function<void()> go = [&]() {
        if (cur.size() == 4) {
            int h = cur[0] * 10 + cur[1];
            int m = cur[2] * 10 + cur[3];
            if (h <= 23 && m <= 59) {
                char buf[8];
                snprintf(buf, sizeof buf, "%02d:%02d", h, m);
                out.push_back(buf);
            }
            return;
        }
        for (int i = 0; i < (int)d.size(); i++) {
            if (used[i] || (i > 0 && d[i] == d[i - 1] && !used[i - 1])) continue;
            used[i] = true;
            cur.push_back(d[i]);
            go();
            cur.pop_back();
            used[i] = false;
        }
    };

    go();
    return out;
}
