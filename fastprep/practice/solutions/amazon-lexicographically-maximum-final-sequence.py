# The final string reads input positions m, m-2, ..., then the rest ascending; put the 1s at the first positions of that read order.
def rearrangeShipmentData(shipmentData: str) -> str:
    m = len(shipmentData)
    ones = shipmentData.count('1')
    order = list(range(m - 1, -1, -2)) + list(range(m % 2, m, 2))  # 0-based: read order of the final string
    res = ['0'] * m
    for p in order[:ones]:
        res[p] = '1'
    return ''.join(res)
