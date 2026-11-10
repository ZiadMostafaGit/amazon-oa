// Min-heap of list heads keyed by (value, list index): pop the smallest, push its successor. O(N log k).
ListNode* mergeKLists(vector<ListNode*>& lists) {
    using Item = tuple<int, int, ListNode*>;   // (value, list index, node)
    priority_queue<Item, vector<Item>, greater<Item>> heap;
    for (int i = 0; i < (int)lists.size(); i++)
        if (lists[i]) heap.push({lists[i]->val, i, lists[i]});
    ListNode dummy{0, nullptr};
    ListNode* tail = &dummy;
    while (!heap.empty()) {
        auto [val, i, node] = heap.top();
        heap.pop();
        if (node->next) heap.push({node->next->val, i, node->next});
        node->next = nullptr;
        tail->next = node;
        tail = node;
    }
    return dummy.next;
}
