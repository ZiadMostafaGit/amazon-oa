// Left-to-right DP on whether the previous city ends up covered; a unit either stays or moves one city left. O(n).
long long maximizeProtectedPopulation(vector<int>& population, string& unit) {
    const long long NEG = LLONG_MIN / 4;
    // cov / unc = best total of finalized cities 0..i-2 when city i-1 is covered / not covered
    long long cov = NEG, unc = 0;
    int n = population.size();
    for (int i = 0; i < n; i++) {
        long long prev = i > 0 ? population[i - 1] : 0;
        if (unit[i] == '1') {
            long long stay = max(cov + prev, unc);                    // city i covered, i-1 keeps its state
            long long move = i > 0 ? max(cov, unc) + prev : NEG;      // unit covers i-1, city i uncovered
            cov = stay;
            unc = move;
        } else {
            unc = max(cov + prev, unc);
            cov = NEG;
        }
    }
    long long last = n ? population[n - 1] : 0;
    return max(cov + last, unc);
}
