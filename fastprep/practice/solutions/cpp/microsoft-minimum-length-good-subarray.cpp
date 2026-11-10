// Sliding window with a frequency map, shrinking from the left while the window still holds k distinct values. O(n).
int findMinimumLengthSubarray(vector<int>& arr, int k) {
    unordered_map<int, int> freq;
    int distinct = 0, best = -1, left = 0;
    for (int right = 0; right < (int)arr.size(); right++) {
        if (freq[arr[right]]++ == 0) distinct++;
        while (distinct >= k) {
            int length = right - left + 1;
            if (best == -1 || length < best) best = length;
            if (--freq[arr[left]] == 0) distinct--;
            left++;
        }
    }
    return best;
}
