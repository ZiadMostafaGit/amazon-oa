// In-place cyclic sort: put each value v in 1..n at index v-1, then scan for the first mismatch. O(n).
int solve(vector<int>& nums) {
    int n = nums.size();
    vector<int> arr = nums;
    for (int i = 0; i < n; i++) {
        while (arr[i] >= 1 && arr[i] <= n && arr[arr[i] - 1] != arr[i]) {
            swap(arr[i], arr[arr[i] - 1]);
        }
    }
    for (int i = 0; i < n; i++) {
        if (arr[i] != i + 1) return i + 1;
    }
    return n + 1;
}
