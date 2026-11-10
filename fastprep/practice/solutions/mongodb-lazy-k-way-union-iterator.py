# Lazy k-way union: min-heap with one (key, iterator, position) head per live iterator; pop all equal heads together.
from typing import List, Optional, Any
import heapq


def runUnionIterator(sortedIterators: List[List[str]], operations: List[str], valueType: str) -> List[str]:
    key = int if valueType == "int" else str
    heap = []
    for i, row in enumerate(sortedIterators):
        if row:
            heap.append((key(row[0]), i, 0))
    heapq.heapify(heap)

    out = []
    for op in operations:
        if op == "has_next":
            out.append("true" if heap else "false")
            continue
        if not heap:
            out.append("ERROR_EXHAUSTED")
            continue
        val = heap[0][0]
        out.append(sortedIterators[heap[0][1]][heap[0][2]])
        while heap and heap[0][0] == val:
            _, i, pos = heapq.heappop(heap)
            row = sortedIterators[i]
            if pos + 1 < len(row):
                heapq.heappush(heap, (key(row[pos + 1]), i, pos + 1))
    return out
