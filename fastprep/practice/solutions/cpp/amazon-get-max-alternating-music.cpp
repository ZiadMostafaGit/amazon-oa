// For each of the two alternating patterns, slide a window that needs at most k flips to match it. O(n).
int getMaxAlternatingMusic(string& music, int k) {
    int n = music.size(), best = 0;
    for (int startBit = 0; startBit < 2; startBit++) {
        auto expected = [&](int i) { return (char)('0' + ((i + startBit) & 1)); };
        int left = 0, cost = 0;
        for (int right = 0; right < n; right++) {
            if (music[right] != expected(right)) cost++;
            while (cost > k) {
                if (music[left] != expected(left)) cost--;
                left++;
            }
            best = max(best, right - left + 1);
        }
    }
    return best;
}
