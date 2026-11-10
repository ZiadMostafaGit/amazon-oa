# Approach: event simulation with a FIFO ready deque, global reservation tokens, and a (deadline, token) min-heap expired before each operation.
from typing import List, Optional, Any
from collections import deque
import heapq
import json


def solve(operations: List[str], taskIds: List[str], timestamps: List[int], leaseDuration: int, maxAttempts: int) -> List[str]:
    ready = deque()            # task ids waiting to be reserved, FIFO
    attempts = {}              # task id -> reservations consumed
    lease = {}                 # task id -> (token, deadline) of its live reservation
    owner = {}                 # token -> task id
    heap = []                  # (deadline, token)
    state = {}                 # task id -> READY / RESERVED / COMPLETED / DEAD
    dlq = []                   # dead-lettered task ids in order
    next_token = 1
    out = []

    def retire(task: str) -> str:
        if attempts.get(task, 0) >= maxAttempts:
            state[task] = "DEAD"
            dlq.append(task)
            return "DEAD_LETTERED"
        state[task] = "READY"
        ready.append(task)
        return "REQUEUED"

    def expire(now: int) -> None:
        while heap and heap[0][0] <= now:
            deadline, token = heapq.heappop(heap)
            task = owner.get(token)
            if task is None or lease.get(task, (None,))[0] != token:
                continue
            del lease[task]
            retire(task)

    def live(task: str, token_s: str, now: int) -> bool:
        try:
            token = int(token_s)
        except ValueError:
            return False
        cur = lease.get(task)
        return cur is not None and cur[0] == token and now < cur[1]

    for i, raw in enumerate(operations):
        parts = raw.split()
        op = parts[0] if parts else ""
        arg = parts[1] if len(parts) > 1 else ""
        task = taskIds[i] if i < len(taskIds) else ""
        now = timestamps[i]
        expire(now)

        if op == "ADD":
            if state.get(task) in ("READY", "RESERVED"):
                out.append("EXISTS")
            else:
                attempts[task] = 0
                state[task] = "READY"
                ready.append(task)
                out.append("ADDED")
        elif op == "RESERVE":
            if not ready:
                out.append("EMPTY")
            else:
                t = ready.popleft()
                attempts[t] = attempts.get(t, 0) + 1
                token = next_token
                next_token += 1
                lease[t] = (token, now + leaseDuration)
                owner[token] = t
                state[t] = "RESERVED"
                heapq.heappush(heap, (now + leaseDuration, token))
                out.append("%s:%d" % (t, token))
        elif op in ("FAIL", "COMPLETE"):
            if not task and arg.isdigit():
                task = owner.get(int(arg), "")
            if live(task, arg, now):
                del lease[task]
                if op == "COMPLETE":
                    state[task] = "COMPLETED"
                    out.append("COMPLETED")
                else:
                    out.append(retire(task))
            else:
                out.append("IGNORED")
        elif op == "STATUS":
            out.append(state.get(task, "UNKNOWN"))
        elif op == "DLQ":
            out.append(json.dumps(dlq, separators=(",", ":")))
        else:
            out.append("IGNORED")
    return out
