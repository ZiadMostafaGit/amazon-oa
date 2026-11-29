# Dedupe on (description, due date) keeping the first, filter done/assigned tasks (a task
# survives only if its parent does), sort siblings, then print the forest in preorder.
from typing import List, Optional, Any, Dict


def orderHierarchicalTasks(taskIds: List[str], descriptions: List[str], dueDates: List[int], isPriority: List[bool], createdDates: List[int], assignees: List[str], completed: List[bool], parentIds: List[str]) -> List[str]:
    n = len(taskIds)
    index: Dict[str, int] = {tid: i for i, tid in enumerate(taskIds)}

    # Reject inputs that break the constraints (lets case generators skip them).
    arrays = (descriptions, dueDates, isPriority, createdDates, assignees, completed, parentIds)
    if any(len(a) != n for a in arrays) or len(index) != n:
        raise ValueError("arrays must have equal length and unique IDs")
    for i in range(n):
        if parentIds[i] != "" and (parentIds[i] not in index or parentIds[i] == taskIds[i]):
            raise ValueError("parent must be another task")
    state = [0] * n          # 0 unseen, 1 on current walk, 2 known acyclic
    for start in range(n):
        walk = []
        i = start
        while i is not None and state[i] == 0:
            state[i] = 1
            walk.append(i)
            p = parentIds[i]
            i = index[p] if p != "" else None
        if i is not None and state[i] == 1:
            raise ValueError("parent links must form a forest")
        for j in walk:
            state[j] = 2

    # Phase 1: keep the first task for each (description, due date) pair.
    seen = set()
    alive = [False] * n
    for i in range(n):
        key = (descriptions[i], dueDates[i])
        if key not in seen:
            seen.add(key)
            alive[i] = True

    # Phase 2: drop done or assigned tasks.
    own_ok = [alive[i] and not completed[i] and assignees[i] == "" for i in range(n)]

    # A task survives only if it and every ancestor pass (memoised walk up the forest).
    survives: List[Optional[bool]] = [None] * n
    for start in range(n):
        path = []
        i = start
        while i is not None and survives[i] is None:
            path.append(i)
            if not own_ok[i]:
                break
            p = parentIds[i]
            i = index[p] if p != "" else None
        if path and not own_ok[path[-1]]:
            res = False
        elif i is None:
            res = True
        else:
            res = survives[i]
        for j in reversed(path):
            if not own_ok[j]:
                res = False
            survives[j] = res

    roots: List[int] = []
    children: Dict[int, List[int]] = {}
    for i in range(n):
        if not survives[i]:
            continue
        p = parentIds[i]
        if p == "":
            roots.append(i)
        else:
            children.setdefault(index[p], []).append(i)

    def key(i: int):
        d = dueDates[i]
        return (d == -1, d, not isPriority[i], createdDates[i], i)

    roots.sort(key=key)
    for lst in children.values():
        lst.sort(key=key)

    # Phase 3: iterative preorder.
    out: List[str] = []
    stack = roots[::-1]
    while stack:
        i = stack.pop()
        p = parentIds[i]
        if p == "":
            out.append("%s: %s" % (taskIds[i], descriptions[i]))
        else:
            out.append("%s: %s: %s: %s" % (taskIds[i], descriptions[i], p, descriptions[index[p]]))
        kids = children.get(i)
        if kids:
            stack.extend(reversed(kids))
    return out
