# Try every final window [L, L+d-1]; ops = max(up-ops, down-ops), where the lighter side tops up its total greedily with the biggest chunks.
from typing import List, Optional, Any


def _ops_for_extra(extra, mins, caps, k):
    # Products on the lighter side: each has a mandatory move mins[i] (maybe 0) and can move up to caps[i] in total.
    # Return the fewest ops (sum of ceil(move/k)) to move mins plus `extra` more in total, or None if impossible.
    ops = 0
    full = 0
    partials = []
    for m, c in zip(mins, caps):
        if m > 0:
            q = -(-m // k)
            ops += q
            free = min(q * k - m, c - m)  # slack left in the last op
            extra -= free
            rem = c - m - free
        else:
            rem = c
        full += rem // k
        if rem % k:
            partials.append(rem % k)
    if extra <= 0:
        return ops
    if extra <= full * k:
        return ops + -(-extra // k)
    extra -= full * k
    ops += full
    partials.sort(reverse=True)
    for p in partials:
        extra -= p
        ops += 1
        if extra <= 0:
            return ops
    return None


def minOperations(prices: List[int], k: int, d: int) -> int:
    lo, hi = min(prices), max(prices)
    if hi - lo < d:
        return 0
    best = None
    for L in range(lo, hi - d + 2):
        R = L + d - 1
        up_need = [L - p for p in prices if p < L]
        dn_need = [p - R for p in prices if p > R]
        U0, D0 = sum(up_need), sum(dn_need)
        if U0 >= D0:
            A = sum(-(-r // k) for r in up_need)
            mins = [max(0, p - R) for p in prices if p > L]
            caps = [p - L for p in prices if p > L]
            B = _ops_for_extra(U0 - D0, mins, caps, k)
        else:
            B = sum(-(-r // k) for r in dn_need)
            mins = [max(0, L - p) for p in prices if p < R]
            caps = [R - p for p in prices if p < R]
            A = _ops_for_extra(D0 - U0, mins, caps, k)
        if A is None or B is None:
            continue
        v = max(A, B)
        if best is None or v < best:
            best = v
    return best if best is not None else -1
