// Floyd: after slow and fast meet, one pointer from the head and one from the meeting point meet at the entry. O(n), O(1) space.
int findCycleEntry(vector<int>& next) {
    if (next.empty()) return -1;
    int slow = 0, fast = 0;
    while (true) {
        if (fast == -1 || next[fast] == -1) return -1;
        slow = next[slow];
        fast = next[next[fast]];
        if (slow == fast) break;
    }
    int a = 0, b = slow;
    while (a != b) { a = next[a]; b = next[b]; }
    return a;
}
