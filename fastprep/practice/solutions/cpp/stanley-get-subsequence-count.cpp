// Count occurrences of s1 as a subsequence of s2: ways[j] = ways to match s1[0..j) so far, updated downward. O(|s1| * |s2|).
long long getSubsequenceCount(string& s1, string& s2) {
    int m = s1.size();
    vector<long long> ways(m + 1, 0);
    ways[0] = 1;
    for (char ch : s2)
        for (int j = m; j >= 1; j--)  // downward: one text character fills one pattern slot
            if (s1[j - 1] == ch) ways[j] += ways[j - 1];
    return ways[m];
}
