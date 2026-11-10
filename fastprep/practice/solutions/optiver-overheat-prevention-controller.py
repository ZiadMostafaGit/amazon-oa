# Tick-driven simulation: settle with frozen per-interval rates, shut down hot cores, apply pending loads, then grow the closed active-cooling set under the Fibonacci passive penalty.
from typing import List, Optional, Any

EPS = 1e-7


def simulateOverheatController(pooledCooling: float, coreIds: List[str], activeCooling: List[float], operations: List[str], operationData: List[List[float]]) -> List[List[str]]:
    n = len(coreIds)
    temp = [20.0] * n
    load = [0.0] * n
    active = [False] * n
    running = [True] * n
    prev = ["idle"] * n
    order = sorted(range(n), key=lambda i: coreIds[i])

    fib = [1, 2]
    while len(fib) < n + 2:
        fib.append(fib[-1] + fib[-2])
    penalty = [0.0] * (n + 1)
    for k in range(1, n + 1):
        penalty[k] = penalty[k - 1] + 0.1 / fib[k - 1]

    def passive(k: int) -> List[float]:
        demand = [load[i] + 2.0 for i in range(n)]
        total = sum(demand)
        cap = pooledCooling * (1.0 - penalty[k])
        if cap >= total:
            return demand
        return [cap * d / total for d in demand]

    def rates() -> List[float]:
        p = passive(sum(active))
        return [0.02 * (load[i] - p[i] - (activeCooling[i] if active[i] else 0.0)) for i in range(n)]

    rate = rates()
    now = 0.0
    pending = {}
    out: List[List[str]] = []
    for op, data in zip(operations, operationData):
        ts = float(data[0])
        if op == "SetCoreLoad":
            pending[int(data[1])] = float(data[2])
            continue
        # settle the interval with frozen rates
        dt = ts - now
        now = ts
        for i in range(n):
            t = temp[i] + rate[i] * dt
            temp[i] = t if t > 20.0 else 20.0
        for i in range(n):
            if running[i] and temp[i] >= 80.0 - EPS:
                running[i] = False
                load[i] = 0.0
                active[i] = False
        for i, w in pending.items():
            if running[i]:
                load[i] = w
            elif temp[i] < 50.0 - EPS:
                running[i] = True
                load[i] = w
        pending = {}
        # choose active cooling from scratch
        sel = [running[i] and temp[i] > 60.0 + EPS for i in range(n)]
        while True:
            p = passive(sum(sel))
            new = [i for i in range(n) if running[i] and not sel[i] and load[i] - p[i] > 25.0 + EPS]
            if not new:
                break
            for i in new:
                sel[i] = True
        active = sel
        rate = rates()
        row = []
        for i in order:
            st = "shutdown" if not running[i] else ("cooling" if active[i] else "idle")
            if st != prev[i]:
                row.append("%s=%s" % (coreIds[i], st))
            prev[i] = st
        out.append(row)
    return out
