// Backtracking row by row; a prefix -> words index gives the candidates whose start matches the column so far.
vector<vector<string>> findWordSquares(vector<string>& words) {
    if (words.empty()) return {};
    int n = words[0].size();
    vector<string> sorted = words;
    sort(sorted.begin(), sorted.end());
    unordered_map<string, vector<string>> byPrefix;
    for (const string& w : sorted)
        for (size_t i = 0; i <= w.size(); i++) byPrefix[w.substr(0, i)].push_back(w);

    vector<vector<string>> result;
    vector<string> square;
    function<void(int)> backtrack = [&](int row) {
        if (row == n) {
            result.push_back(square);
            return;
        }
        string prefix;
        for (int k = 0; k < row; k++) prefix += square[k][row];
        auto it = byPrefix.find(prefix);
        if (it == byPrefix.end()) return;
        for (const string& cand : it->second) {
            square.push_back(cand);
            backtrack(row + 1);
            square.pop_back();
        }
    };
    backtrack(0);
    return result;
}
