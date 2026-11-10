// Sliding window with a need-counter over t's characters: grow right until nothing is missing, then shrink left. O(n).
string minWindow(string& s, string& t) {
    if (t.empty() || t.size() > s.size()) return "";
    vector<int> need(256, 0);
    for (char ch : t) need[(unsigned char)ch]++;
    int missing = t.size();
    int bestLen = s.size() + 1, bestStart = 0, left = 0;
    for (int right = 0; right < (int)s.size(); right++) {
        if (need[(unsigned char)s[right]]-- > 0) missing--;
        while (missing == 0) {
            if (right - left + 1 < bestLen) {
                bestLen = right - left + 1;
                bestStart = left;
            }
            if (++need[(unsigned char)s[left]] > 0) missing++;
            left++;
        }
    }
    return bestLen > (int)s.size() ? "" : s.substr(bestStart, bestLen);
}
