// Quickselect with a random pivot and a three-way partition. Average O(n).
int findKthLargest(vector<int>& nums, int k) {
    vector<int> arr = nums;
    int target = (int)arr.size() - k;   // index in ascending order
    int lo = 0, hi = (int)arr.size() - 1;
    mt19937 rng(12345);
    while (lo < hi) {
        int pivot = arr[uniform_int_distribution<int>(lo, hi)(rng)];
        int i = lo, j = hi, p = lo;
        while (p <= j) {
            if (arr[p] < pivot) swap(arr[i++], arr[p++]);
            else if (arr[p] > pivot) swap(arr[p], arr[j--]);
            else p++;
        }
        // now arr[lo..i-1] < pivot, arr[i..j] == pivot, arr[j+1..hi] > pivot
        if (target < i) hi = i - 1;
        else if (target > j) lo = j + 1;
        else return pivot;
    }
    return arr[lo];
}
