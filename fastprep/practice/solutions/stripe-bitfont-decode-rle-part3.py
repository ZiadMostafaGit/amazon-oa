# Alternating white-first RLE codec (0-9,a-z = 0-35); runs over 35 split with z + opposite-color 0; tagged encode/decode/render/roundtrip.
from typing import List

ALPHA = "0123456789abcdefghijklmnopqrstuvwxyz"


def _decode(row: str) -> str:
    parts = []
    pixel = '0'
    for c in row:
        parts.append(pixel * ALPHA.index(c))
        pixel = '1' if pixel == '0' else '0'
    return ''.join(parts)


def _encode(bits: str) -> str:
    if not bits:
        return ""
    out = []
    if bits[0] == '1':
        out.append('0')
    i = 0
    n = len(bits)
    while i < n:
        j = i
        while j < n and bits[j] == bits[i]:
            j += 1
        k = j - i
        while k > 35:
            out.append('z')
            out.append('0')
            k -= 35
        out.append(ALPHA[k])
        i = j
    return ''.join(out)


def _render(bits: str) -> str:
    return bits.replace('0', '.').replace('1', '#')


def decodeRle(encodedRows: List[str]) -> List[str]:
    result: List[str] = []
    for row in encodedRows:
        if ':' in row:
            cmd, payload = row.split(':', 1)
            if cmd == 'encode':
                result.append(_encode(payload))
            elif cmd == 'decode':
                result.append(_decode(payload))
            elif cmd == 'render':
                result.append(_render(_decode(payload)))
            else:
                result.append(_render(_decode(_encode(payload))))
        else:
            result.append(_decode(row))
    return result
