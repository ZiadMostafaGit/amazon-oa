// Trie insert; find walks the trie, and a '.' branches into every child (DFS). O(len) insert, O(26^dots * len) find.
struct WildNode {
    map<char, WildNode*> kids;
    bool isEnd = false;
};

static bool findPattern(WildNode* node, const string& pattern, size_t i) {
    if (i == pattern.size()) return node->isEnd;
    char ch = pattern[i];
    if (ch == '.') {
        for (auto& [key, child] : node->kids)
            if (findPattern(child, pattern, i + 1)) return true;
        return false;
    }
    auto it = node->kids.find(ch);
    return it != node->kids.end() && findPattern(it->second, pattern, i + 1);
}

vector<bool> solve(vector<vector<string>>& operations) {
    WildNode* root = new WildNode();
    vector<bool> out;
    for (auto& op : operations) {
        const string& word = op[1];
        if (op[0] == "insert") {
            WildNode* node = root;
            for (char ch : word) {
                WildNode*& next = node->kids[ch];
                if (!next) next = new WildNode();
                node = next;
            }
            node->isEnd = true;
        } else {
            out.push_back(findPattern(root, word, 0));
        }
    }
    return out;
}
