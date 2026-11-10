// Floyd: a fast pointer (two steps) meets a slow pointer (one step) only if there is a cycle. O(n) time, O(1) space.
bool hasLinkedListCycle(vector<int>& next) {
    int n = next.size();
    if (n == 0) return false;
    // -1 ends the list; like the reference, other negative links count from the back
    auto at = [&](int i) { return next[i < 0 ? i + n : i]; };
    int slow = 0, fast = 0;
    while (fast != -1 && at(fast) != -1) {
        slow = at(slow);
        fast = at(at(fast));
        if (slow == fast) return true;
    }
    return false;
}
