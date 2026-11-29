# BFS from the root with column offsets; BFS order already gives top-to-bottom, left-to-right within a column.
from collections import defaultdict, deque
from typing import List, Optional, Any


def verticalOrder(root: Optional["TreeNode"]) -> List[List[int]]:
    if root is None:
        return []
    cols = defaultdict(list)
    q = deque([(root, 0)])
    lo = hi = 0
    while q:
        node, c = q.popleft()
        cols[c].append(node.val)
        lo, hi = min(lo, c), max(hi, c)
        if node.left is not None:
            q.append((node.left, c - 1))
        if node.right is not None:
            q.append((node.right, c + 1))
    return [cols[c] for c in range(lo, hi + 1)]
