# Lazy min-heap of (load, target) for least-loaded routing, plus object-affinity counts, capacity checks and shutdown rerouting.
import heapq
from typing import List


def routeRequests(numTargets: int, maxConnectionsPerTarget: int, requests: List[str]) -> List[str]:
    load = [0] * (numTargets + 1)
    heap = [(0, i) for i in range(1, numTargets + 1)]
    conns = {}          # connectionId -> (userId, objectId, target)
    by_target = [set() for _ in range(numTargets + 1)]
    obj_target = {}
    obj_count = {}
    out: List[str] = []

    def least(excluded):
        held = None
        while heap:
            l, t = heap[0]
            if l != load[t]:
                heapq.heappop(heap)
                continue
            if t == excluded:
                held = heapq.heappop(heap)
                continue
            break
        best = heap[0][1] if heap else None
        if held is not None:
            heapq.heappush(heap, held)
        return best

    def set_load(t, v):
        load[t] = v
        heapq.heappush(heap, (v, t))

    def remove(cid):
        user, obj, t = conns.pop(cid)
        by_target[t].discard(cid)
        set_load(t, load[t] - 1)
        obj_count[obj] -= 1
        if obj_count[obj] == 0:
            del obj_count[obj]
            del obj_target[obj]
        return user, obj

    def place(cid, user, obj, excluded):
        if obj in obj_target:
            t = obj_target[obj]
        else:
            t = least(excluded)
            if t is None:
                return
        if load[t] >= maxConnectionsPerTarget:
            return
        conns[cid] = (user, obj, t)
        by_target[t].add(cid)
        set_load(t, load[t] + 1)
        obj_target[obj] = t
        obj_count[obj] = obj_count.get(obj, 0) + 1
        out.append("%s,%s,%d" % (cid, user, t))

    for req in requests:
        parts = req.split(",", 3)
        kind = parts[0]
        if kind == "CONNECT":
            cid, user, obj = parts[1], parts[2], parts[3]
            if cid in conns:
                u, _o, t = conns[cid]
                out.append("%s,%s,%d" % (cid, u, t))
                continue
            place(cid, user, obj, None)
        elif kind == "DISCONNECT":
            cid = parts[1]
            if cid in conns:
                remove(cid)
        elif kind == "SHUTDOWN":
            t = int(parts[1])
            evicted = sorted(by_target[t])
            info = [(cid,) + remove(cid) for cid in evicted]
            for cid, user, obj in info:
                place(cid, user, obj, t)
    return out
