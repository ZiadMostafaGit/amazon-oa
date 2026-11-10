# Compact effective add/remove log (version == log length); checkout truncates and replays; best tier per ingredient.
from typing import List, Optional, Any


def processCart(recipeNames: List[str], recipeIngredients: List[List[str]], discountedIngredients: List[str], discountThresholds: List[int], discountAmounts: List[int], operations: List[List[str]]) -> List[int]:
    catalog = {name: recipeIngredients[i] for i, name in enumerate(recipeNames)}
    tiers = {}
    for ing, th, amt in zip(discountedIngredients, discountThresholds, discountAmounts):
        tiers.setdefault(ing, []).append((th, amt))

    history: List[tuple] = []
    cart = set()
    counts = {}

    def apply(kind: str, name: str) -> None:
        d = 1 if kind == "add_recipe" else -1
        if d == 1:
            cart.add(name)
        else:
            cart.discard(name)
        for ing in catalog.get(name, ()):
            counts[ing] = counts.get(ing, 0) + d

    out: List[int] = []
    for op in operations:
        kind = op[0]
        if kind == "add_recipe" or kind == "remove_recipe":
            name = op[1]
            present = name in cart
            if (kind == "add_recipe") == present:
                continue
            history.append((kind, name))
            apply(kind, name)
        elif kind in ("get_total_discounts", "get_total_discount"):
            total = 0
            for ing, rows in tiers.items():
                c = counts.get(ing, 0)
                best = None
                for th, amt in rows:
                    if th <= c and (best is None or th > best[0]):
                        best = (th, amt)
                if best:
                    total += best[1]
            out.append(total)
        elif kind == "get_version":
            out.append(len(history))
        elif kind == "checkout":
            v = int(op[1])
            if v < len(history):
                del history[v:]
                cart.clear()
                counts.clear()
                for k, n in history:
                    apply(k, n)
    return out
