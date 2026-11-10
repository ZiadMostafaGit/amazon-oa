// Trie of sentences with a count at each end; follow the typed prefix one step per char and rank the sentences below it.
struct AcNode {
    map<char, AcNode*> kids;
    bool ends = false;                                // a sentence ends here
    int count = 0;
};

vector<vector<string>> autocomplete(vector<string>& sentences, vector<int>& times, string& inputs) {
    AcNode* root = new AcNode();
    auto add = [&](const string& s, int t) {
        AcNode* node = root;
        for (char ch : s) {
            AcNode*& next = node->kids[ch];
            if (!next) next = new AcNode();
            node = next;
        }
        node->ends = true;
        node->count += t;
    };
    for (size_t i = 0; i < min(sentences.size(), times.size()); i++) add(sentences[i], times[i]);

    auto collect = [&](AcNode* start, const string& prefix) {
        vector<pair<int, string>> found;              // (-count, sentence) sorts hottest first, then alphabetically
        vector<pair<AcNode*, string>> stack{{start, prefix}};
        while (!stack.empty()) {
            auto [cur, text] = stack.back();
            stack.pop_back();
            if (cur->ends) found.push_back({-cur->count, text});
            for (auto& [ch, child] : cur->kids) stack.push_back({child, text + ch});
        }
        sort(found.begin(), found.end());
        vector<string> top;
        for (size_t i = 0; i < found.size() && i < 3; i++) top.push_back(found[i].second);
        return top;
    };

    vector<vector<string>> out;
    string query;
    AcNode* node = root;
    for (char ch : inputs) {
        if (ch == '#') {
            add(query, 1);
            query.clear();
            node = root;
            out.push_back({});
            continue;
        }
        query += ch;
        if (node) {
            auto it = node->kids.find(ch);
            node = it == node->kids.end() ? nullptr : it->second;
        }
        out.push_back(node ? collect(node, query) : vector<string>{});
    }
    return out;
}
