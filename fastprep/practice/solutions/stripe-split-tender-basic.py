# Event simulation in integer cents: drain the customer's gift-card balance first, remainder to the credit card.
from typing import List
from collections import deque


def processEvents(events: List[str]) -> List[str]:
    wallets = {}  # customer -> deque of [card_id, balance_cents]
    out: List[str] = []
    for line in events:
        parts = line.split(",")
        kind = parts[1]
        if kind == "ADD_GIFTCARD":
            customer, card_id, amount = parts[2], parts[3], int(parts[4])
            if amount > 0:
                wallets.setdefault(customer, deque()).append([card_id, amount])
            out.append("")
        elif kind == "CHARGE":
            customer, remaining = parts[3], int(parts[4])
            used = []
            wallet = wallets.get(customer)
            while wallet and remaining > 0:
                card = wallet[0]
                take = min(card[1], remaining)
                card[1] -= take
                remaining -= take
                used.append("%s:%d" % (card[0], take))
                if card[1] == 0:
                    wallet.popleft()
            out.append(",".join([str(remaining)] + used))
        else:
            out.append("")
    return out
