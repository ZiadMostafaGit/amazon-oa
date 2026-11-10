// 0/1 knapsack with three capacities: state is (a, b, c) used budget, all three swept downward. O(n * A * B * C).
int maximizeKnapsackValue(vector<int>& values, vector<int>& firstCosts, vector<int>& secondCosts, vector<int>& thirdCosts, int firstCapacity, int secondCapacity, int thirdCapacity) {
    int A = firstCapacity, B = secondCapacity, C = thirdCapacity;
    vector<vector<vector<int>>> best(A + 1, vector<vector<int>>(B + 1, vector<int>(C + 1, 0)));
    // zip semantics: only positions present in all four lists count
    size_t n = min({values.size(), firstCosts.size(), secondCosts.size(), thirdCosts.size()});
    for (size_t i = 0; i < n; i++) {
        int v = values[i], x = firstCosts[i], y = secondCosts[i], z = thirdCosts[i];
        if (x > A || y > B || z > C) continue;
        for (int a = A; a >= x; a--)
            for (int b = B; b >= y; b--)
                for (int c = C; c >= z; c--)
                    best[a][b][c] = max(best[a][b][c], best[a - x][b - y][c - z] + v);
    }
    return best[A][B][C];
}
