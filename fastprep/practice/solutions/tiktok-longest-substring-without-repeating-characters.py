# Sliding window with last-seen index map. O(n) time.
def lengthOfLongestSubstring(text: str) -> int:
    last = {}
    best = 0
    start = 0
    for i, ch in enumerate(text):
        if last.get(ch, -1) >= start:
            start = last[ch] + 1
        last[ch] = i
        if i - start + 1 > best:
            best = i - start + 1
    return best
