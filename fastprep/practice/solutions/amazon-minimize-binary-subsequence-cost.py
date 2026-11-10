# Exchange argument: an optimal fill is a block of one bit then the other over the '!'s; try both orders and every split.
MOD = 1_000_000_007


def minimizeBinarySubsequenceCost(binaryString: str, x: int, y: int) -> int:
    s = binaryString
    n = len(s)

    def cost_of(t):
        z = o = c = 0
        for ch in t:
            if ch == '0':
                c += o * y
                z += 1
            else:
                c += z * x
                o += 1
        return c

    qs = [i for i, ch in enumerate(s) if ch == '!']
    # prefix counts of fixed zeros / ones
    pz = [0] * (n + 1)
    po = [0] * (n + 1)
    for i, ch in enumerate(s):
        pz[i + 1] = pz[i] + (ch == '0')
        po[i + 1] = po[i] + (ch == '1')
    tz, to = pz[n], po[n]
    m = len(qs)
    best = None
    for A, B in (('0', '1'), ('1', '0')):
        cur = cost_of(s.replace('!', B))
        if best is None or cur < best:
            best = cur
        for k, p in enumerate(qs):  # flip the k-th '!' from B to A; earlier '!'s are A, later are B
            zb = pz[p] + (k if A == '0' else 0)
            ob = po[p] + (k if A == '1' else 0)
            after_q = m - k - 1
            za = tz - pz[p + 1] + (after_q if B == '0' else 0)
            oa = to - po[p + 1] + (after_q if B == '1' else 0)

            def contrib(c):
                return ob * y + oa * x if c == '0' else zb * x + za * y
            cur += contrib(A) - contrib(B)
            if cur < best:
                best = cur
    return best % MOD
