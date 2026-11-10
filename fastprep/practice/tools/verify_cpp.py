#!/usr/bin/env python3
"""Check C++ reference solutions (solutions/cpp/<id>.cpp) the way users are judged.

    python3 tools/verify_cpp.py <id> [<id> ...]
    python3 tools/verify_cpp.py --all          # and rewrite solutions/cpp/VERIFIED.json

A C++ reference passes when it compiles and matches every visible example and
every generated case (those come from the verified Python reference). Only
passing ones are shown in the app.
"""
import json, os, sys, time
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import fpdb, runner, solutions  # noqa: E402

DIR = os.path.join(HERE, "solutions", "cpp")
INDEX = os.path.join(DIR, "VERIFIED.json")


def check(bank, pid):
    d = bank.detail(pid)
    path = os.path.join(DIR, pid + ".cpp")
    if not d:
        return False, "no such problem"
    if not os.path.exists(path):
        return False, "no solutions/cpp/%s.cpp" % pid
    code = open(path, encoding="utf-8").read()
    out_t = ((d.get("examples") or [{}])[0] or {}).get("outputType") or "int"
    cases = bank.runnable_cases(d)
    for g in solutions.generated_cases(pid):
        cases.append({"id": g["id"], "inputs": g["inputs"], "outputType": out_t,
                      "expectedRaw": g["expectedRaw"]})
    v = d.get("algorithmOutputValidator")
    if v:
        for c in cases:
            c["validator"] = v
    r = runner.run_cpp(code, cases, d)
    if r.get("compileError"):
        return False, "compile error: " + r["compileError"][:600]
    res = r.get("results") or []
    bad = [x for x in res if x.get("ok") is False]
    if not res:
        return False, r.get("error") or "no results"
    if bad:
        x = bad[0]
        return False, "%d/%d — case %s: %s" % (len(res) - len(bad), len(res), x.get("id"),
                                                (x.get("error") or "got %s, expected %s" % (x.get("got"), x.get("expected")))[:300])
    return True, "%d/%d" % (len(res), len(res))


def main(argv):
    bank = fpdb.Bank()
    if argv and argv[0] == "--all":
        ids = sorted(n[:-4] for n in os.listdir(DIR) if n.endswith(".cpp")) if os.path.isdir(DIR) else []
        with ThreadPoolExecutor(6) as ex:
            results = list(ex.map(lambda p: (p,) + check(bank, p), ids))
        out = {}
        for pid, ok, msg in results:
            print("%-5s %-50s %s" % ("ok" if ok else "FAIL", pid, msg))
            out[pid] = {"ok": ok, "note": msg, "checkedAt": time.strftime("%Y-%m-%d")}
        with open(INDEX, "w") as f:
            json.dump({"problems": out}, f, indent=1, sort_keys=True)
        print("\n%d verified, %d failing -> solutions/cpp/VERIFIED.json"
              % (sum(1 for v in out.values() if v["ok"]), sum(1 for v in out.values() if not v["ok"])))
        return 0
    rc = 0
    for pid in argv:
        ok, msg = check(bank, pid)
        print("%-5s %-50s %s" % ("ok" if ok else "FAIL", pid, msg))
        rc |= 0 if ok else 1
    return rc


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
