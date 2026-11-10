// Two pointers with a tail pointer: always link the smaller head, then attach the leftover. O(n + m).
ListNode* mergeTwoLists(ListNode* list1, ListNode* list2) {
    ListNode dummy{0, nullptr};
    ListNode* tail = &dummy;
    ListNode *a = list1, *b = list2;
    while (a && b) {
        if (a->val <= b->val) { tail->next = a; a = a->next; }
        else { tail->next = b; b = b->next; }
        tail = tail->next;
    }
    tail->next = a ? a : b;
    return dummy.next;
}
