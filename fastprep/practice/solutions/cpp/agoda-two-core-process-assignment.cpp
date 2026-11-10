// Minimise the busier core = put the lighter core as close to total/2 as possible: subset-sum DP. O(n * total).
vector<int> distributeProcesses(vector<int>& time) {
    int total = accumulate(time.begin(), time.end(), 0);
    int half = total / 2;
    vector<char> reach(half + 1, 0);
    reach[0] = 1;
    for (int t : time)
        for (int s = half; s >= t; s--)
            if (reach[s - t]) reach[s] = 1;
    int light = half;
    while (!reach[light]) light--;
    return {total - light, light};
}
