// Sliding window tracking the most frequent character's count; shrink while window - maxFreq > k. O(n * alphabet).
int characterReplacement(string& s, int k) {
    vector<int> counts(256, 0);
    int left = 0, maxFreq = 0, best = 0;
    for (int right = 0; right < (int)s.size(); right++) {
        maxFreq = max(maxFreq, ++counts[(unsigned char)s[right]]);
        while ((right - left + 1) - maxFreq > k) {
            counts[(unsigned char)s[left]]--;
            left++;
            maxFreq = *max_element(counts.begin(), counts.end());
        }
        best = max(best, right - left + 1);
    }
    return best;
}
