// Prefix sums keyed by expertise balance (+1 developer, -1 marketer); keep the min skill prefix per balance. O(n).
long long getMaxSkillSum(vector<int>& expertise, vector<int>& skill) {
    long long best = 0, total = 0;
    int balance = 0;
    unordered_map<int, long long> first{{0, 0}};  // balance -> smallest prefix total seen with it
    for (size_t i = 0; i < expertise.size() && i < skill.size(); i++) {
        balance += expertise[i] == 1 ? 1 : -1;
        total += skill[i];
        auto it = first.find(balance);
        if (it != first.end()) {
            best = max(best, total - it->second);
            it->second = min(it->second, total);
        } else {
            first[balance] = total;
        }
    }
    return best;
}
