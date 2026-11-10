// BFS over genes: each step changes one letter to another of ACGT, staying inside the bank. O(bank * L * 4).
int minMutation(string& startGene, string& endGene, vector<string>& bank) {
    if (startGene == endGene) return 0;
    unordered_set<string> valid(bank.begin(), bank.end());
    if (!valid.count(endGene)) return -1;
    unordered_set<string> seen{startGene};
    queue<pair<string, int>> q;
    q.push({startGene, 0});
    while (!q.empty()) {
        auto [gene, d] = q.front();
        q.pop();
        for (size_t i = 0; i < gene.size(); i++) {
            for (char ch : string("ACGT")) {
                if (ch == gene[i]) continue;
                string nxt = gene;
                nxt[i] = ch;
                if (!valid.count(nxt) || seen.count(nxt)) continue;
                if (nxt == endGene) return d + 1;
                seen.insert(nxt);
                q.push({nxt, d + 1});
            }
        }
    }
    return -1;
}
