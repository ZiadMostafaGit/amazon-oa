# Iterative in-place reversal: walk the list flipping each next pointer.
from typing import Optional, Any


def solve(head):
    prev = None
    cur = head
    while cur is not None:
        nxt = cur.next
        cur.next = prev
        prev = cur
        cur = nxt
    return prev
