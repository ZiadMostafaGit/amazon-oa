# Good = 0*1* or 1*0*: try every split point with prefix counts and take the cheapest flip count.
def convertToGoodString(s: str) -> int:
    n = len(s)
    total1 = s.count('1')
    total0 = n - total1
    best = n
    ones = zeros = 0  # counts in s[:i]
    for i in range(n + 1):
        # 0*1*: flip ones in prefix, zeros in suffix
        best = min(best, ones + (total0 - zeros))
        # 1*0*: flip zeros in prefix, ones in suffix
        best = min(best, zeros + (total1 - ones))
        if i < n:
            if s[i] == '1':
                ones += 1
            else:
                zeros += 1
    return best
