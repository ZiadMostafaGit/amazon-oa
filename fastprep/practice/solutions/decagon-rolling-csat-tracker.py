# Deque of active ids in timestamp order plus per-score counts (scores 1..5): exact reduced-fraction average, nearest-rank percentile.
from collections import deque
from math import gcd
from typing import List


def rollingCsat(operations: List[List[str]], windowSize: int) -> List[str]:
    order = deque()          # (timestamp, id)
    active = {}              # id -> score
    cnt = [0] * 6
    total = 0
    clock = 0
    out = []

    def expire():
        nonlocal total
        low = clock - windowSize
        while order and order[0][0] < low:
            _, rid = order.popleft()
            s = active.pop(rid)
            cnt[s] -= 1
            total -= s

    for op in operations:
        kind = op[0]
        if kind == "RECORD":
            rid, s, t = op[1], int(op[2]), int(op[3])
            clock = t
            expire()
            order.append((t, rid))
            active[rid] = s
            cnt[s] += 1
            total += s
        elif kind == "AVERAGE":
            clock = int(op[1])
            expire()
            m = len(active)
            if m == 0:
                out.append("EMPTY")
            else:
                g = gcd(total, m)
                out.append("%d/%d" % (total // g, m // g))
        elif kind == "UPDATE":
            expire()
            rid, s = op[1], int(op[2])
            if rid in active:
                old = active[rid]
                cnt[old] -= 1
                total -= old
                active[rid] = s
                cnt[s] += 1
                total += s
        else:
            expire()
            p = int(op[1])
            m = len(active)
            if m == 0:
                out.append("EMPTY")
                continue
            rank = (p * m + 99) // 100
            acc = 0
            for s in range(1, 6):
                acc += cnt[s]
                if acc >= rank:
                    out.append(str(s))
                    break
    return out
