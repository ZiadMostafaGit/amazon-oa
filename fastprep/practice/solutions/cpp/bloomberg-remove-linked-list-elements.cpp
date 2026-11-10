// A dummy node before the head makes deleting the head the same as deleting any other node. O(n).
ListNode* removeElements(ListNode* head, int val) {
    ListNode dummy{0, head};
    ListNode* prev = &dummy;
    while (prev->next) {
        if (prev->next->val == val) prev->next = prev->next->next;
        else prev = prev->next;
    }
    return dummy.next;
}
