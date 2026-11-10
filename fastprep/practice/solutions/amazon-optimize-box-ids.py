# A digit with a smaller digit somewhere to its right must move, so it becomes min(d+1, 9); then output all digits sorted.
def optimizeBoxIds(boxIds: str) -> str:
    out = []
    smallest = '9'
    for ch in reversed(boxIds):
        if ch > smallest:
            out.append(min(chr(ord(ch) + 1), '9'))
        else:
            out.append(ch)
            smallest = ch
    return ''.join(sorted(out))
