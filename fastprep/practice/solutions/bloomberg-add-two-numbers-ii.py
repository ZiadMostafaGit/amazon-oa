# Read both lists' digits onto stacks (inputs untouched), add from the least
# significant end, and prepend each result digit so the output is forward order.
from typing import Optional, Any


def addTwoNumbersForward(l1: Optional["ListNode"], l2: Optional["ListNode"]) -> Optional["ListNode"]:
    a, b = [], []
    while l1:
        a.append(l1.val)
        l1 = l1.next
    while l2:
        b.append(l2.val)
        l2 = l2.next
    head = None
    carry = 0
    while a or b or carry:
        s = carry + (a.pop() if a else 0) + (b.pop() if b else 0)
        carry, d = divmod(s, 10)
        node = ListNode(d)
        node.next = head
        head = node
    return head
