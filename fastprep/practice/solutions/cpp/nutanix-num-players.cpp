// Scores are 0..100: counting sort into buckets, walk from 100 down; a score's rank is 1 + the number of higher scores. O(n + 100).
int numPlayers(int k, vector<int>& scores) {
    vector<int> bucket(101, 0);
    for (int s : scores) bucket[s]++;
    int higher = 0, result = 0;
    for (int s = 100; s >= 1; s--) {  // score 0 never counts
        if (bucket[s] == 0) continue;
        if (higher + 1 > k) break;
        result += bucket[s];
        higher += bucket[s];
    }
    return result;
}
