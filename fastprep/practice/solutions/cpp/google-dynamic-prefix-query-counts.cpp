// Trie where each node counts the stored words passing through it; delete checks the word exists, then decrements its path. O(len) per op.
struct CountNode {
    unordered_map<char, CountNode*> kids;
    int passing = 0, ending = 0;
};

static CountNode* childOf(CountNode* node, char ch) {
    auto it = node->kids.find(ch);
    return it == node->kids.end() ? nullptr : it->second;
}

vector<int> solve(vector<string>& operations, vector<string>& values) {
    CountNode* root = new CountNode();
    vector<int> out;
    for (size_t i = 0; i < min(operations.size(), values.size()); i++) {   // pairs up like zip
        const string& op = operations[i];
        const string& s = values[i];
        if (op == "insert") {
            CountNode* node = root;
            node->passing++;
            for (char ch : s) {
                CountNode*& next = node->kids[ch];
                if (!next) next = new CountNode();
                node = next;
                node->passing++;
            }
            node->ending++;
        } else if (op == "delete") {
            vector<CountNode*> path{root};
            CountNode* node = root;
            for (char ch : s) {
                node = childOf(node, ch);
                if (!node) break;
                path.push_back(node);
            }
            if (!node || node->ending == 0) continue;
            node->ending--;
            for (CountNode* p : path) p->passing--;
        } else {
            CountNode* node = root;
            for (char ch : s) {
                node = childOf(node, ch);
                if (!node) break;
            }
            out.push_back(node ? node->passing : 0);
        }
    }
    return out;
}
