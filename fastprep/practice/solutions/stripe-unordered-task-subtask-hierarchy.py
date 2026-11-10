# Bucket subtasks by parent id, then emit tasks sorted by (date, id) with sorted subtasks; last child gets "\- ".
from typing import List


def printTaskHierarchy(lines: List[str]) -> List[str]:
    tasks = []
    children = {}
    for line in lines:
        rec = line.split(",")
        if rec[1] == "task":
            tasks.append((rec[0], rec[2], rec[3]))
        else:
            children.setdefault(rec[3], []).append((rec[0], rec[2], rec[4]))
    tasks.sort(key=lambda t: (t[0], t[1]))
    out = []
    for _date, task_id, name in tasks:
        out.append(name)
        kids = sorted(children.get(task_id, []), key=lambda t: (t[0], t[1]))
        for k, (_d, _sid, sub_name) in enumerate(kids):
            out.append(("\\- " if k == len(kids) - 1 else "|- ") + sub_name)
    return out
