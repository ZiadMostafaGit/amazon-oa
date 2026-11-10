// Sort; a valid selection is a run where neighbouring sorted values differ by at most 1. Longest such run. O(n log n).
int maxTickets(vector<int>& tickets) {
    vector<int> t = tickets;
    sort(t.begin(), t.end());
    int best = 1, run = 1;
    for (size_t i = 1; i < t.size(); i++) {
        run = ((long long)t[i] - t[i - 1] <= 1) ? run + 1 : 1;
        best = max(best, run);
    }
    return best;
}
