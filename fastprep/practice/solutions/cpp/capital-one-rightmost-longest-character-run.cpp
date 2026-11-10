// Single pass over runs, keeping the last run whose length is >= the best so far (rightmost wins ties). O(n).
string rightmostLongestCharacterRun(string& source) {
    char bestChar = source[0];
    int bestLen = 0, n = source.size(), i = 0;
    while (i < n) {
        int j = i;
        while (j < n && source[j] == source[i]) j++;
        if (j - i >= bestLen) {
            bestLen = j - i;
            bestChar = source[i];
        }
        i = j;
    }
    return string(1, bestChar) + to_string(bestLen);
}
