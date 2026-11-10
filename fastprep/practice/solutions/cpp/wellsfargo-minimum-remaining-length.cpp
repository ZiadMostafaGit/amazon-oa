// Any character followed by 'B' forms AB or BB, so a 'B' cancels whatever is on top of the stack; only its size matters. O(n).
int getMinimumRemainingLength(string& seq) {
    int size = 0;
    for (char ch : seq) {
        if (ch == 'B' && size) size--;
        else size++;
    }
    return size;
}
