#!/usr/bin/env python3
"""Check the cards of the Learn path (topics/learn/).

    tools/cards.py                       every card in ORDER.json
    tools/cards.py heap bfs              only these
    tools/cards.py --cses cses.html --cf cf.json   also check the practice links
        curl -s https://cses.fi/problemset/ -o cses.html
        curl -s https://codeforces.com/api/problemset.problems -o cf.json

A card's code is compiled together with its proof (asserts against a slow,
obvious version) and run, so a card can never show code that is wrong."""
import json, os, re, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIR = os.path.join(HERE, "topics", "learn")
LIMIT = {"say": 170, "how": 520, "cost": 60, "trap": 260}
KEYS = {"slug", "say", "how", "clues", "cost", "picture", "trap", "code", "proof", "practice", "ask"}


def picture(p):
    bad, kind, frames = [], p.get("kind"), p.get("frames") or []
    if not 3 <= len(frames) <= 8:
        bad.append("3 to 8 frames, not %d" % len(frames))
    for n, f in enumerate(frames):
        at = "frame %d: " % (n + 1)
        if not f.get("say") or len(f["say"]) > 130:
            bad.append(at + "say is missing or longer than 130")
        if kind == "row":
            for r in f.get("rows") or [{}]:
                k = len(r.get("cells") or [])
                if not 1 <= k <= 12:
                    bad.append(at + "a row has 1 to 12 cells")
                if any(len(str(c)) > 4 for c in r.get("cells") or []):
                    bad.append(at + "a cell holds at most 4 characters")
                use = r.get("on", []) + r.get("done", []) + r.get("off", []) + r.get("win", []) + list(r.get("ptr", {}).values())
                if any(not isinstance(i, int) or not 0 <= i < k for i in use):
                    bad.append(at + "an index is outside the row")
                if set(r) - {"name", "cells", "on", "done", "off", "win", "ptr"}:
                    bad.append(at + "unknown key in a row: %s" % (set(r) - {"name", "cells", "on", "done", "off", "win", "ptr"}))
            if len(f.get("rows") or []) > 4:
                bad.append(at + "at most 4 rows")
        elif kind == "grid":
            c = f.get("cells") or [[]]
            if len({len(r) for r in c}) != 1 or not 1 <= len(c) <= 7 or not 1 <= len(c[0]) <= 9:
                bad.append(at + "a grid is a rectangle of at most 7 by 9")
            for r, q in f.get("on", []) + f.get("done", []) + f.get("off", []):
                if not (0 <= r < len(c) and 0 <= q < len(c[0])):
                    bad.append(at + "a cell is outside the grid")
        elif kind == "graph":
            nodes, edges = p.get("nodes") or {}, [tuple(e[:2]) for e in p.get("edges") or []]
            if not 2 <= len(nodes) <= 12 or any(not (0 <= x <= 100 and 0 <= y <= 60) for x, y in nodes.values()):
                bad.append("2 to 12 nodes inside 100 by 60")
            if any(a not in nodes or b not in nodes for a, b in edges):
                bad.append("an edge names an unknown node")
            for i in f.get("on", []) + f.get("done", []) + f.get("off", []) + list(f.get("label", {})):
                if i not in nodes:
                    bad.append(at + "unknown node %r" % (i,))
            for a, b in f.get("walk", []) + f.get("cut", []):
                if (a, b) not in edges and (b, a) not in edges:
                    bad.append(at + "no edge %s-%s" % (a, b))
        elif kind == "bars":
            k = len(f.get("bars") or [])
            if not 2 <= k <= 14 or any(i >= k for i in f.get("on", []) + f.get("done", []) + f.get("off", [])):
                bad.append(at + "2 to 14 bars, indices inside")
        else:
            return ["unknown picture kind %r" % kind]
    return bad


def check(slug, cses=None, cf=None, build=True):
    path = os.path.join(DIR, slug + ".json")
    if not os.path.exists(path):
        return ["no card"]
    c = json.load(open(path, encoding="utf-8"))
    bad = []
    if set(c) != KEYS:
        bad.append("keys: missing %s, extra %s" % (sorted(KEYS - set(c)), sorted(set(c) - KEYS)))
        return bad
    if c["slug"] != slug:
        bad.append("slug is %r" % c["slug"])
    for k, n in LIMIT.items():
        if not c[k] or len(c[k]) > n:
            bad.append("%s is empty or longer than %d (%d)" % (k, n, len(c[k])))
    if not 2 <= len(c["clues"]) <= 3 or any(len(x) > 110 for x in c["clues"]):
        bad.append("2 or 3 clues of at most 110 characters")
    lines = c["code"].split("\n")
    if len(lines) > 34 or any(len(l) > 92 for l in lines) or "\t" in c["code"]:
        bad.append("code: at most 34 lines of 92 characters, spaces only (%d lines, widest %d)" % (len(lines), max(map(len, lines))))
    a = c["ask"]
    if set(a) != {"q", "options", "a", "why"} or len(a["options"]) != 3 or a["a"] not in (0, 1, 2) or len(set(a["options"])) != 3:
        bad.append("ask: q, three different options, a (0-2), why")
    bad += picture(c["picture"])
    if len(c["practice"]) != 3:
        bad.append("three practice problems")
    for p in c["practice"]:
        if p["at"] == "CSES":
            if cses and cses.get(p["id"]) != p["name"]:
                bad.append("CSES %s is %r, not %r" % (p["id"], cses.get(p["id"]), p["name"]))
        elif p["at"] == "Codeforces":
            if cf and cf.get(p["id"], (None,))[0] != p["name"]:
                bad.append("Codeforces %s is %r, not %r" % (p["id"], cf.get(p["id"]), p["name"]))
        else:
            bad.append("practice at CSES or Codeforces")
    if "assert" not in c["proof"]:
        bad.append("the proof asserts nothing")
    if not build:
        return bad
    with tempfile.TemporaryDirectory() as d:
        src = "#include <bits/stdc++.h>\n#include <cassert>\nusing namespace std;\n" + c["code"] + "\nint main() {\n" + c["proof"] + "\n}\n"
        with open(d + "/a.cpp", "w") as f:
            f.write(src)
        r = subprocess.run(["g++", "-std=c++20", "-O1", "-Wall", "-Wno-sign-compare", "-Wno-unused-function", "-fsanitize=address,undefined",
                            "-o", d + "/a", d + "/a.cpp"], capture_output=True, text=True)
        if r.returncode or "warning:" in r.stderr:
            bad.append("compile: " + r.stderr[:900])
        if not r.returncode:
            try:
                r = subprocess.run([d + "/a"], capture_output=True, text=True, timeout=20, input="")
                if r.returncode:
                    bad.append("proof failed: " + (r.stderr or r.stdout)[-600:])
            except subprocess.TimeoutExpired:
                bad.append("proof took over 20 s")
    return bad


def main():
    args, cses, cf = sys.argv[1:], {}, {}
    while args and args[0] in ("--cses", "--cf"):
        flag, name = args.pop(0), args.pop(0)
        if flag == "--cses":
            cses = dict(re.findall(r'/problemset/task/(\d+)\W[^>]*>([^<]+)<', open(name, encoding="utf-8").read().replace("&#39;", "'")))
        else:
            cf = {"%d%s" % (p["contestId"], p["index"]): (p["name"], p.get("rating"))
                  for p in json.load(open(name, encoding="utf-8"))["result"]["problems"]}
    order = json.load(open(os.path.join(DIR, "ORDER.json"), encoding="utf-8"))
    seen, wrong = [], 0
    for lv in order["levels"]:
        for t in lv["topics"]:
            late = [n for n in t["needs"] if n not in seen]
            if late:
                wrong += 1
                print("ORDER  %s comes before what it needs: %s" % (t["slug"], late))
            seen.append(t["slug"])
    for slug in args or seen:
        bad = check(slug, cses, cf)
        wrong += bool(bad)
        print(("ok     " if not bad else "WRONG  ") + slug + "".join("\n         " + b for b in bad))
    print("%d wrong" % wrong)
    return bool(wrong)


if __name__ == "__main__":
    sys.exit(main())
