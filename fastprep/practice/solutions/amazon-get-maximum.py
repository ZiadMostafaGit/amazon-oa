# Monotonic stack on c[i] = a[i] - i: the best staircase ending at r extends the one ending at the previous smaller c.
from typing import List, Optional, Any


def getMaximum(numProducts: List[int]) -> int:
    a = numProducts
    dp = [0] * len(a)
    st = []
    best = 0
    for r, v in enumerate(a):
        c = v - r
        while st and a[st[-1]] - st[-1] >= c:
            st.pop()
        j = st[-1] if st else -1
        lo = max(j + 1, r - v + 1)  # leftmost index in this run (values stay >= 1)
        cnt = r - lo + 1
        first = v - cnt + 1
        dp[r] = (first + v) * cnt // 2 + (dp[j] if j >= 0 and lo == j + 1 else 0)
        st.append(r)
        if dp[r] > best:
            best = dp[r]
    return best
