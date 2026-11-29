# Iterative preorder with an explicit stack: push the next node, then the child, so the child list comes first.
from typing import List


def flattenMultilevelList(values: List[int], nextIndices: List[int], childIndices: List[int], headIndex: int) -> List[List[int]]:
    if headIndex < 0 or not values:
        return []
    order = []
    stack = [headIndex]
    while stack:
        node = stack.pop()
        while node != -1:
            order.append(node)
            if childIndices[node] != -1:
                if nextIndices[node] != -1:
                    stack.append(nextIndices[node])
                node = childIndices[node]
            else:
                node = nextIndices[node]
    m = len(order)
    return [[values[v], p - 1, p + 1 if p + 1 < m else -1] for p, v in enumerate(order)]
