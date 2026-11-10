# Most digits wins: use as few large digits as possible (smallest feasible count), then put them first.
def largestNumberWithDigitSum(x: int, y: int, n: int) -> str:
    a, b = min(x, y), max(x, y)
    for q in range(n // b + 1):
        rest = n - q * b
        if rest % a == 0:
            return str(b) * q + str(a) * (rest // a)
    return ""
