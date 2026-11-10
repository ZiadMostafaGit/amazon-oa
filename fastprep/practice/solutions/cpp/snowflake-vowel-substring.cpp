// Two pointers over each maximal vowel-only block, counting windows that hold all five vowels. O(n).
static bool isVowel(char c) { return c == 'a' || c == 'e' || c == 'i' || c == 'o' || c == 'u'; }

// Substrings of s[lo, hi) (all vowels) that contain all five vowels.
static int countBlock(const string& s, int lo, int hi) {
    map<char, int> counts;
    int left = lo, result = 0;
    for (int right = lo; right < hi; right++) {
        counts[s[right]]++;
        while (counts[s[left]] > 1) {  // shrink while the leftmost character is redundant
            counts[s[left]]--;
            left++;
        }
        if (counts.size() == 5) result += left - lo + 1;  // any start in [lo, left] works
    }
    return result;
}

int vowelSubstring(string& s) {
    int total = 0, n = s.size(), start = 0;
    while (start < n) {
        if (!isVowel(s[start])) {
            start++;
            continue;
        }
        int end = start;
        while (end < n && isVowel(s[end])) end++;
        total += countBlock(s, start, end);
        start = end;
    }
    return total;
}
