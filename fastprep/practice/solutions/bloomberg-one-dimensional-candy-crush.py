# Stack of (char, run length). A run is crushed once it is complete (the next char
# differs, or input ends); popping it lets the run below merge with what follows.
def crushCandy(s: str, k: int) -> str:
    st = []  # [char, count]
    for ch in s:
        if st and st[-1][0] == ch:
            st[-1][1] += 1
            continue
        if st and st[-1][1] >= k:
            st.pop()
            if st and st[-1][0] == ch:
                st[-1][1] += 1
                continue
        st.append([ch, 1])
    if st and st[-1][1] >= k:
        st.pop()
    return "".join(c * n for c, n in st)
