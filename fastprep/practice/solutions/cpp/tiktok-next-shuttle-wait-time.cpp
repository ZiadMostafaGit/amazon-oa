// Convert times to minutes and lower_bound for the first departure >= now. O(n).
static int toMinutes(const string& t) { return stoi(t.substr(0, 2)) * 60 + stoi(t.substr(3)); }

string nextShuttleWait(vector<string>& shuttle_times, string& current_time) {
    vector<int> times;
    for (const string& t : shuttle_times) times.push_back(toMinutes(t));
    int now = toMinutes(current_time);
    auto it = lower_bound(times.begin(), times.end(), now);
    if (it == times.end()) return "-1";
    int wait = *it - now;
    char buf[16];
    snprintf(buf, sizeof buf, "%02d:%02d", wait / 60, wait % 60);
    return buf;
}
