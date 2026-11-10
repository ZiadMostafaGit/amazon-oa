// Iterative cartesian product: extend every combination so far by each letter of the next digit. O(4^n * n).
vector<string> letterCombinations(string& digits) {
    if (digits.empty()) return {};
    static const unordered_map<char, string> KEYPAD = {
        {'2', "abc"}, {'3', "def"}, {'4', "ghi"}, {'5', "jkl"},
        {'6', "mno"}, {'7', "pqrs"}, {'8', "tuv"}, {'9', "wxyz"},
    };
    vector<string> combos{""};
    for (char ch : digits) {
        auto it = KEYPAD.find(ch);
        const string letters = it == KEYPAD.end() ? "" : it->second;
        vector<string> next;
        for (const string& prefix : combos)
            for (char letter : letters) next.push_back(prefix + letter);
        combos = move(next);
    }
    return combos;
}
