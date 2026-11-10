# Try every (day, office) change in O(1) each: suffix sums for the tail, a 5-letter monotonic stack for the head.
def calculateMaxSalary(schedule: str) -> int:
    VAL = [1, 10, 100, 1000, 10000]
    s = [ord(ch) - 65 for ch in schedule]
    n = len(s)
    if n == 0:
        return 0
    # suf_max[i] = max letter in s[i:], -1 if empty; suf_sum[i] = salary of s[i:] on its own
    suf_max = [-1] * (n + 1)
    suf_sum = [0] * (n + 1)
    for i in range(n - 1, -1, -1):
        suf_sum[i] = suf_sum[i + 1] + (VAL[s[i]] if s[i] >= suf_max[i + 1] else -VAL[s[i]])
        suf_max[i] = max(suf_max[i + 1], s[i])
    best = None
    dominated = 0      # sum of -value for prefix days already beaten by a later prefix day
    cnt = [0] * 5      # prefix days not yet beaten inside the prefix, by letter
    for i in range(n):
        tail_max = suf_max[i + 1]
        for c in range(5):
            M = max(c, tail_max)
            head = dominated
            for L in range(5):
                if cnt[L]:
                    head += cnt[L] * (VAL[L] if L >= M else -VAL[L])
            mid = VAL[c] if c >= tail_max else -VAL[c]
            tot = head + mid + suf_sum[i + 1]
            if best is None or tot > best:
                best = tot
        # push the real s[i] into the prefix state
        x = s[i]
        for L in range(x):
            if cnt[L]:
                dominated -= cnt[L] * VAL[L]
                cnt[L] = 0
        cnt[x] += 1
    return best
