// Sliding window with a last-seen index per character: jump the start past a repeat. O(n).
int lengthOfLongestSubstring(string& s) {
    vector<int> last(256, -1);
    int best = 0, start = 0;
    for (int i = 0; i < (int)s.size(); i++) {
        unsigned char ch = s[i];
        if (last[ch] >= start) start = last[ch] + 1;
        last[ch] = i;
        best = max(best, i - start + 1);
    }
    return best;
}
