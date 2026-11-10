// Reverse the first k nodes, split into stable divisible / other chains, then weave them. O(n).
ListNode* rearrangeDivisible(ListNode* head, int divisor, int k) {
    // 1. reverse the first k nodes in place
    if (k > 0 && head) {
        ListNode *prev = nullptr, *cur = head;
        for (int i = 0; i < k; i++) {
            ListNode* nxt = cur->next;
            cur->next = prev;
            prev = cur;
            cur = nxt;
        }
        head->next = cur;          // old head is now the k-th node
        head = prev;
    }
    // 2. split into two stable chains (dummy heads keep the appends simple)
    ListNode divDummy{0, nullptr}, othDummy{0, nullptr};
    ListNode *divTail = &divDummy, *othTail = &othDummy;
    for (ListNode* cur = head; cur;) {
        ListNode* nxt = cur->next;
        cur->next = nullptr;
        if (cur->val % divisor == 0) divTail = divTail->next = cur;
        else othTail = othTail->next = cur;
        cur = nxt;
    }
    // 3. weave them, starting with a divisible node
    ListNode *a = divDummy.next, *b = othDummy.next;
    ListNode dummy{0, nullptr};
    ListNode* tail = &dummy;
    bool takeA = true;
    while (a || b) {
        ListNode* node;
        if ((takeA && a) || !b) { node = a; a = a->next; }
        else { node = b; b = b->next; }
        node->next = nullptr;
        tail = tail->next = node;
        takeA = !takeA;
    }
    return dummy.next;
}
