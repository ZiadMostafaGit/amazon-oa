// Kahn-style BFS over items: each available item decrements the missing count of recipes using it; a recipe at zero becomes available. O(total ingredients).
vector<string> findAllRecipes(vector<string>& recipes, vector<vector<string>>& ingredients, vector<string>& supplies) {
    int n = recipes.size(), m = ingredients.size();
    vector<int> needs(m);
    unordered_map<string, vector<int>> users;         // item -> recipes that need it
    for (int i = 0; i < m; i++) {
        set<string> distinct(ingredients[i].begin(), ingredients[i].end());
        needs[i] = distinct.size();
        for (const string& item : distinct) users[item].push_back(i);
    }
    vector<bool> made(n, false);
    queue<string> q;
    for (const string& s : supplies) q.push(s);
    unordered_set<string> have(supplies.begin(), supplies.end());
    while (!q.empty()) {
        string item = q.front();
        q.pop();
        auto it = users.find(item);
        if (it == users.end()) continue;
        for (int i : it->second) {
            if (--needs[i] == 0 && !made[i]) {
                made[i] = true;
                if (have.insert(recipes[i]).second) q.push(recipes[i]);
            }
        }
    }
    vector<string> out;
    for (int i = 0; i < n; i++)
        if (made[i]) out.push_back(recipes[i]);
    return out;
}
