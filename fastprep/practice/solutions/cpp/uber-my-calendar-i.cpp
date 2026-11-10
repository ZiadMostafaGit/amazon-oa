// Keep accepted bookings in a map ordered by start; check the neighbours on each side for half-open overlap. O(log n) per booking.
vector<bool> bookCalendar(vector<int>& starts, vector<int>& ends) {
    map<int, int> booked;   // start -> end
    vector<bool> res;
    for (size_t i = 0; i < starts.size(); i++) {
        int s = starts[i], e = ends[i];
        auto next = booked.upper_bound(s);   // first booking starting after s
        bool ok = true;
        if (next != booked.begin() && prev(next)->second > s) ok = false;
        if (ok && next != booked.end() && next->first < e) ok = false;
        if (ok) booked[s] = e;
        res.push_back(ok);
    }
    return res;
}
