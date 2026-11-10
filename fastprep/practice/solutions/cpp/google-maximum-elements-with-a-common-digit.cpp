// Counting: for each digit 0-9, count how many numbers contain it; take the max. O(10 * n * digits).
int solution(vector<int>& numbers) {
    int best = 0;
    for (char digit = '0'; digit <= '9'; digit++) {
        int count = 0;
        for (int value : numbers) {
            if (to_string(value).find(digit) != string::npos) count++;
        }
        best = max(best, count);
    }
    return best;
}
