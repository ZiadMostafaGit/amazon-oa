// State machine: the heading indexes a clockwise table "NESW"; L/R turn by -1/+1 mod 4, M steps forward. O(len(commands)).
string getRoverPosition(vector<int>& start, string& direction, string& commands) {
    const string heads = "NESW";
    const int dx[4] = {0, 1, 0, -1};
    const int dy[4] = {1, 0, -1, 0};
    long long x = start[0], y = start[1];
    int d = heads.find(direction);
    for (char ch : commands) {
        if (ch == 'L') d = (d + 3) % 4;
        else if (ch == 'R') d = (d + 1) % 4;
        else if (ch == 'M') {
            x += dx[d];
            y += dy[d];
        }
    }
    return to_string(x) + " " + to_string(y) + " " + heads[d];
}
