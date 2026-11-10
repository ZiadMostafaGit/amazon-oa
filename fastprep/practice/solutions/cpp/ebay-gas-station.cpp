// One pass: if the running tank goes negative, no start up to here works; restart after it. O(n).
int canCompleteCircuit(vector<int>& gas, vector<int>& cost) {
    long long total = 0, tank = 0;
    int start = 0;
    for (int i = 0; i < (int)gas.size(); i++) {
        long long d = (long long)gas[i] - cost[i];
        total += d;
        tank += d;
        if (tank < 0) {
            start = i + 1;
            tank = 0;
        }
    }
    return total >= 0 ? start : -1;
}
