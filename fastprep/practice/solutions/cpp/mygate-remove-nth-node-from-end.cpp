// Two pointers n nodes apart: when the lead reaches the last node, the trailer sits just before the target. O(length).
ListNode* removeNthFromEnd(ListNode* head, int n) {
    ListNode dummy{0, head};
    ListNode *lead = &dummy, *trail = &dummy;
    for (int i = 0; i < n; i++) lead = lead->next;
    while (lead->next) {
        lead = lead->next;
        trail = trail->next;
    }
    trail->next = trail->next->next;
    return dummy.next;
}
