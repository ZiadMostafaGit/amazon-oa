// Split into two chains in one pass (every third node vs the rest), then append the thirds after the rest. O(n).
ListNode* groupThirdNodes(ListNode* head) {
    ListNode keep{0, nullptr}, third{0, nullptr};
    ListNode *keepTail = &keep, *thirdTail = &third;
    int pos = 1;
    for (ListNode* cur = head; cur; pos++) {
        ListNode* nxt = cur->next;
        cur->next = nullptr;
        if (pos % 3 == 0) { thirdTail->next = cur; thirdTail = cur; }
        else { keepTail->next = cur; keepTail = cur; }
        cur = nxt;
    }
    keepTail->next = third.next;
    return keep.next;
}
