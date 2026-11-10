# The array is always a rotation of 1..n read forwards or backwards: BFS over the 2n (direction, offset) states.
from collections import deque
from typing import List


def minOperationsToSortPermutation(arr: List[int]) -> int:
    n = len(arr)
    if n <= 1:
        return 0
    starts = []
    s = arr[0] - 1  # increasing: arr[k] = (s + k) % n + 1
    if all(arr[k] == (s + k) % n + 1 for k in range(n)):
        starts.append((0, s))
    if all(arr[k] == (s - k) % n + 1 for k in range(n)):  # decreasing: arr[k] = (t - k) % n + 1
        starts.append((1, s))
    dist = {st: 0 for st in starts}
    q = deque(starts)
    while q:
        d, o = q.popleft()
        if d == 0 and o == 0:
            return dist[(d, o)]
        if d == 0:
            nxt = [(0, (o + 1) % n), (1, (o - 1) % n)]
        else:
            nxt = [(1, (o - 1) % n), (0, (o + 1) % n)]
        for st in nxt:
            if st not in dist:
                dist[st] = dist[(d, o)] + 1
                q.append(st)
    return -1
