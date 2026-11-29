# Kahn's topological sort processed in rounds: each round is every course whose
# prerequisites are all done, sorted ascending. A cycle makes it impossible -> [].
from typing import List, Optional, Any


def solve(numCourses: int, prerequisites: List[List[int]]) -> List[List[int]]:
    adj = [[] for _ in range(numCourses)]
    indeg = [0] * numCourses
    for course, pre in prerequisites:
        adj[pre].append(course)
        indeg[course] += 1
    level = [v for v in range(numCourses) if indeg[v] == 0]
    rounds = []
    done = 0
    while level:
        level.sort()
        rounds.append(level)
        done += len(level)
        nxt = []
        for v in level:
            for w in adj[v]:
                indeg[w] -= 1
                if indeg[w] == 0:
                    nxt.append(w)
        level = nxt
    return rounds if done == numCourses else []
