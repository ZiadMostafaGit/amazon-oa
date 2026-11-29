# Event-id dedupe set + per-payment state machine (create/authorize/capture/refund) with blocked-merchant set.
from typing import List


def processEvents(events: List[str]) -> List[str]:
    seen = set()
    payments = {}
    order = []
    blocked = set()
    for row in events:
        parts = row.split(",")
        if len(parts) != 7:
            continue
        event_id, event_time, etype, payment_id, ptype, merchant_id, amount = parts
        if event_id in seen:
            continue
        seen.add(event_id)
        if etype == "merchant_update":
            if merchant_id != "-" and amount.isdigit() and 80 <= int(amount) <= 100:
                blocked.add(merchant_id)
            continue
        if etype == "refund":
            rec = payments.get(payment_id)
            if rec is not None and rec["state"] == "successful":
                rec["state"] = "refunded"
                rec["last"] = event_time
            continue
        if etype != "payment":
            continue
        if ptype == "create":
            if payment_id in payments:
                continue
            payments[payment_id] = {
                "merchant": "" if merchant_id == "-" else merchant_id,
                "state": "created", "auth": 0, "cap": 0, "last": event_time,
            }
            order.append(payment_id)
            continue
        rec = payments.get(payment_id)
        if rec is None:
            continue
        st = rec["state"]
        if ptype == "authorize":
            if st not in ("created", "authorized") or rec["merchant"] in blocked:
                continue
            rec["auth"] += int(amount)
            rec["state"] = "authorized"
        elif ptype == "capture":
            if st not in ("authorized", "partially_captured"):
                continue
            rec["cap"] += int(amount)
            rec["state"] = "successful" if rec["cap"] >= rec["auth"] else "partially_captured"
        else:
            continue
        rec["last"] = event_time
    out = []
    for pid in order:
        r = payments[pid]
        out.append("%s,%s,%s,%d,%d,%s" % (pid, r["merchant"], r["state"], r["auth"], r["cap"], r["last"]))
    return out
