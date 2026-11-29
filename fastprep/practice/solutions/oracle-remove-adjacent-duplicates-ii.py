# Stack of [char, run length]; pop a run as soon as it reaches k. O(n).
def removeDuplicates(s: str, k: int) -> str:
    st = []
    for ch in s:
        if st and st[-1][0] == ch:
            st[-1][1] += 1
            if st[-1][1] == k:
                st.pop()
        else:
            st.append([ch, 1])
    return "".join(c * n for c, n in st)
