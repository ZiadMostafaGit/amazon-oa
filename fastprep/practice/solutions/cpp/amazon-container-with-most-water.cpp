// Two pointers from both ends, moving the shorter side inward. O(n).
int solve(vector<int>& height) {
    int i = 0, j = (int)height.size() - 1;
    long long best = 0;
    while (i < j) {
        long long area = (long long)min(height[i], height[j]) * (j - i);
        best = max(best, area);
        if (height[i] < height[j]) i++;
        else j--;
    }
    return best;
}
