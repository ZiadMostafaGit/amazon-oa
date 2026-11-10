// Probe k nodes ahead; if a full group exists, reverse it in place and stitch it after the previous group. O(n), O(1) space.
ListNode* reverseKGroup(ListNode* head, int k) {
    ListNode dummy{0, head};
    ListNode* prevTail = &dummy;       // last node of the already-processed part
    ListNode* cur = head;
    while (cur) {
        ListNode* probe = cur;
        int cnt = 0;
        while (probe && cnt < k) { probe = probe->next; cnt++; }
        if (cnt < k) { prevTail->next = cur; break; }
        // reverse k nodes starting at cur; probe is the node after the group
        ListNode *prev = probe, *node = cur;
        for (int i = 0; i < k; i++) {
            ListNode* nxt = node->next;
            node->next = prev;
            prev = node;
            node = nxt;
        }
        prevTail->next = prev;
        prevTail = cur;
        cur = probe;
    }
    return dummy.next;
}
