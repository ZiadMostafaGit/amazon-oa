# DP over positions: ways[d] = number of valid fillings of the prefix ending in digit d.
# A position allowing digit d extends every prefix not ending in d: total - ways[d].
MOD = 10**9 + 7


def getNumOfWays(s: str) -> int:
    ways = None
    for ch in s:
        allowed = range(10) if ch == "?" else (int(ch),)
        new = [0] * 10
        if ways is None:
            for d in allowed:
                new[d] = 1
        else:
            total = sum(ways) % MOD
            for d in allowed:
                new[d] = (total - ways[d]) % MOD
        ways = new
    return sum(ways) % MOD
