// Backtrack over the end of the next piece, recursing only when the piece is a palindrome; sort the result. O(n * 2^n).
vector<vector<string>> palindromePartitions(string& text) {
    int n = text.size();
    vector<vector<string>> out;
    vector<string> cur;

    function<void(int)> go = [&](int start) {
        if (start == n) {
            out.push_back(cur);
            return;
        }
        for (int end = start + 1; end <= n; end++) {
            string piece = text.substr(start, end - start);
            if (equal(piece.begin(), piece.end(), piece.rbegin())) {
                cur.push_back(piece);
                go(end);
                cur.pop_back();
            }
        }
    };

    go(0);
    sort(out.begin(), out.end());
    return out;
}
