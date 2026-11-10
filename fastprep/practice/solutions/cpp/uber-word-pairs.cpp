// Trie with two counters per node (words ending here, words passing through); each new word pairs with earlier prefixes/extensions. O(total length).
struct PairNode {
    unordered_map<char, PairNode*> kids;
    long long ending = 0, passing = 0;
};

int wordPairs(vector<string>& magics) {
    PairNode* root = new PairNode();
    long long total = 0;
    for (const string& w : magics) {
        PairNode* node = root;
        for (char c : w) {
            PairNode*& next = node->kids[c];
            if (!next) next = new PairNode();
            node = next;
            total += node->ending;                   // earlier word that is a prefix of w (proper or equal)
        }
        total += node->passing - node->ending;       // earlier word that w is a proper prefix of
        // register w
        node = root;
        for (char c : w) {
            node = node->kids[c];
            node->passing++;
        }
        node->ending++;
    }
    return (int)total;
}
