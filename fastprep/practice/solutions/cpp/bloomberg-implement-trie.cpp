// Trie with a child map and an end-of-word flag per node; insert/search/startsWith each walk one path. O(total length).
struct TrieNode {
    unordered_map<char, TrieNode*> kids;
    bool isEnd = false;
};

vector<bool> trieOperations(vector<string>& operations, vector<string>& values) {
    TrieNode* root = new TrieNode();
    vector<bool> out;
    for (size_t i = 0; i < min(operations.size(), values.size()); i++) {   // pairs up like zip
        const string& op = operations[i];
        const string& word = values[i];
        TrieNode* node = root;
        if (op == "insert") {
            for (char ch : word) {
                TrieNode*& next = node->kids[ch];
                if (!next) next = new TrieNode();
                node = next;
            }
            node->isEnd = true;
            continue;
        }
        for (char ch : word) {
            auto it = node->kids.find(ch);
            node = it == node->kids.end() ? nullptr : it->second;
            if (!node) break;
        }
        if (!node) out.push_back(false);
        else if (op == "search") out.push_back(node->isEnd);
        else out.push_back(true);                      // startsWith
    }
    return out;
}
