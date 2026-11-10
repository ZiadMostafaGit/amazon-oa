// Build a singly linked list, find the middle with slow/fast pointers, reverse the second half in place, and compare. O(n) time.
bool isPalindrome(vector<int>& values) {
    vector<ListNode> nodes(values.size());   // storage for the list
    for (size_t i = 0; i < values.size(); i++)
        nodes[i] = ListNode{values[i], i + 1 < values.size() ? &nodes[i + 1] : nullptr};
    ListNode* head = nodes.empty() ? nullptr : &nodes[0];
    if (!head || !head->next) return true;

    // locate the middle
    ListNode *slow = head, *fast = head;
    while (fast->next && fast->next->next) {
        slow = slow->next;
        fast = fast->next->next;
    }

    // reverse the second half, starting after slow
    ListNode* prev = nullptr;
    for (ListNode* cur = slow->next; cur;) {
        ListNode* nxt = cur->next;
        cur->next = prev;
        prev = cur;
        cur = nxt;
    }

    for (ListNode *a = head, *b = prev; b; a = a->next, b = b->next)
        if (a->val != b->val) return false;
    return true;
}
