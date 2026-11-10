// Count letters of s up, letters of t down; anagrams iff every count returns to zero. O(n).
bool isAnagram(string& s, string& t) {
    if (s.size() != t.size()) return false;
    int count[26] = {0};
    for (char ch : s) count[ch - 'a']++;
    for (char ch : t) {
        if (--count[ch - 'a'] < 0) return false;
    }
    return true;
}
