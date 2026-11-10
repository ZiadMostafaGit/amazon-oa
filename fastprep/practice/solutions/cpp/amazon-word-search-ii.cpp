// Trie of the words plus backtracking DFS from every cell; found words are removed and empty branches pruned. O(cells * 4^L).
struct WordNode {
    unordered_map<char, WordNode*> kids;
    string word;                                      // non-empty when a word ends here and is not found yet
};

static void searchFrom(vector<vector<char>>& board, int i, int j, WordNode* node, vector<string>& found) {
    char ch = board[i][j];
    auto it = node->kids.find(ch);
    if (it == node->kids.end()) return;
    WordNode* nxt = it->second;
    if (!nxt->word.empty()) {
        found.push_back(nxt->word);
        nxt->word.clear();
    }
    board[i][j] = '#';
    static const int DI[] = {1, -1, 0, 0}, DJ[] = {0, 0, 1, -1};
    for (int d = 0; d < 4; d++) {
        int ni = i + DI[d], nj = j + DJ[d];
        if (ni >= 0 && ni < (int)board.size() && nj >= 0 && nj < (int)board[0].size() && board[ni][nj] != '#')
            searchFrom(board, ni, nj, nxt, found);
    }
    board[i][j] = ch;
    if (nxt->kids.empty() && nxt->word.empty()) node->kids.erase(ch);   // prune an exhausted branch
}

vector<string> solve(vector<vector<char>>& board, vector<string>& words) {
    if (board.empty() || board[0].empty()) return {};
    WordNode* root = new WordNode();
    for (const string& w : words) {
        WordNode* node = root;
        for (char ch : w) {
            WordNode*& next = node->kids[ch];
            if (!next) next = new WordNode();
            node = next;
        }
        node->word = w;
    }
    vector<string> found;
    for (int i = 0; i < (int)board.size(); i++)
        for (int j = 0; j < (int)board[0].size(); j++)
            searchFrom(board, i, j, root, found);
    return found;
}
