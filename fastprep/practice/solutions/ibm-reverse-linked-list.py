# Iterative pointer reversal: walk the list, pointing each node back at its predecessor.
from typing import Optional, Any


def reverseList(head: Optional['ListNode']) -> Optional['ListNode']:
    prev = None
    while head is not None:
        nxt = head.next
        head.next = prev
        prev = head
        head = nxt
    return prev
