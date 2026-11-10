# Servers on each diagonal (x-y and x+y constant) sorted by x; skip visited ones with path-compressed "next unvisited" pointers.
from typing import List, Optional, Any


def findFinalServer(locations: List[List[int]], redirectRecords: List[int]) -> List[int]:
    n = len(locations)
    if n == 0:
        return []
    # For each diagonal family: groups of server ids sorted by x, and each server's (group, position).
    fams = []
    for key in (lambda p: p[0] - p[1], lambda p: p[0] + p[1]):
        groups = {}
        for i, p in enumerate(locations):
            groups.setdefault(key(p), []).append(i)
        lists, where = [], [None] * n
        for ids in groups.values():
            ids.sort(key=lambda i: locations[i][0])
            g = len(lists)
            lists.append(ids)
            for pos, i in enumerate(ids):
                where[i] = (g, pos)
        # right[g][p]: smallest unvisited position >= p (len = none); left[g][p+1]: largest unvisited position <= p, stored shifted by 1 (0 = none)
        right = [list(range(len(ids) + 1)) for ids in lists]
        left = [list(range(len(ids) + 1)) for ids in lists]
        fams.append((lists, where, right, left))

    def find(par, x):
        root = x
        while par[root] != root:
            root = par[root]
        while par[x] != root:
            par[x], x = root, par[x]
        return root

    def visit(i):
        for lists, where, right, left in fams:
            g, pos = where[i]
            right[g][pos] = pos + 1
            left[g][pos + 1] = pos

    cur = 0
    visit(0)
    for d in redirectRecords:
        # dirs 1 (+,+) and 4 (-,-) lie on x-y = const; dirs 2 (+,-) and 3 (-,+) on x+y = const
        lists, where, right, left = fams[0] if d in (1, 4) else fams[1]
        g, pos = where[cur]
        if d in (1, 2):              # x increases
            q = find(right[g], pos + 1)
            nxt = lists[g][q] if q < len(lists[g]) else None
        else:                        # x decreases
            q = find(left[g], pos)   # shifted: position q-1
            nxt = lists[g][q - 1] if q > 0 else None
        if nxt is not None and locations[nxt][0] != locations[cur][0]:
            cur = nxt
            visit(cur)
    return list(locations[cur])


solve = findFinalServer
