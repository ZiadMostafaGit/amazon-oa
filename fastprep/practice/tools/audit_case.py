#!/usr/bin/env python3
"""Check a problem's test cases against an independent brute-force solution.

    python3 tools/audit_case.py <id>              uses solutions/brute/<id>.py
    python3 tools/audit_case.py <id> <file.py>    any file defining brute(...)
    python3 tools/audit_case.py --all             every problem that has a brute

A brute file defines `brute(*args)` taking the same arguments as the reference
(lists, ints, strings, ListNode / TreeNode objects from parsing.py) - written
from the statement alone, as simply as possible (exhaustive search is fine:
generated cases are small). Every published example and every generated case
is run through it and compared with the stored expected answer the same way
the judge compares. A disagreement means the case, the reference or the brute
is wrong; the published examples settle which.

Exit status 1 if anything disagrees.
"""
import json, os, sys, multiprocessing as mp

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import fpdb, parsing, solutions  # noqa: E402

BRUTE_DIR = os.path.join(HERE, "solutions", "brute")


def _cases(bank, pid):
    d = bank.detail(pid)
    out = []
    for c in bank.runnable_cases(d):
        out.append(("example %s" % c["id"], c["inputs"], c.get("expectedRaw"), c["outputType"]))
    out_t = ((d.get("examples") or [{}])[0] or {}).get("outputType") or "int"
    for g in solutions.generated_cases(pid):
        out.append(("generated %s" % g["id"], g["inputs"], g["expectedRaw"], out_t))
    return d, out


def _worker(path, cases, validator, q):
    import io
    from contextlib import redirect_stdout
    ns = {"ListNode": parsing.ListNode, "TreeNode": parsing.TreeNode, "__name__": "__brute__"}
    try:
        exec(compile(open(path).read(), path, "exec"), ns)
        fn = ns["brute"]
    except Exception as e:
        q.put([("load", False, "could not load the brute: %r" % e)])
        return
    res = []
    for label, inputs, expected, out_t in cases:
        try:
            args = [parsing.parse_value(i["rawValue"], i["type"]) for i in inputs]
            with redirect_stdout(io.StringIO()):
                got = fn(*args)
            if validator:
                ok, got_s, why = parsing.validate_output(got, validator,
                    {i["name"]: parsing.parse_value(i["rawValue"], i["type"]) for i in inputs}, out_t)
                # a validator problem accepts any valid answer: check the brute's own answer is valid
                res.append((label, ok, "" if ok else "brute's answer %s rejected: %s" % (got_s, why)))
                continue
            if expected is None:
                res.append((label, True, ""))
                continue
            ok, got_s, exp_s = parsing.compare_output(got, expected, out_t)
            res.append((label, ok, "" if ok else "input %s\n      brute %s   stored %s" % (
                ", ".join("%s=%s" % (i["name"], i["rawValue"]) for i in inputs), got_s, exp_s)))
        except Exception as e:
            res.append((label, False, "brute raised %r on %s" % (
                e, ", ".join("%s=%s" % (i["name"], i["rawValue"]) for i in inputs))))
    q.put(res)


def audit(bank, pid, path=None, timeout=60):
    path = path or os.path.join(BRUTE_DIR, pid + ".py")
    if not os.path.exists(path):
        return None, ["no brute file at %s" % path]
    d, cases = _cases(bank, pid)
    q = mp.Queue()
    p = mp.Process(target=_worker, args=(path, cases, d.get("algorithmOutputValidator"), q))
    p.start()
    p.join(timeout)
    if p.is_alive():
        p.kill()
        return False, ["the brute took longer than %d s over %d cases" % (timeout, len(cases))]
    res = q.get() if not q.empty() else [("run", False, "the brute crashed")]
    bad = ["%s: %s" % (l, why) for l, ok, why in res if not ok]
    return not bad, bad + ["%d/%d cases agree" % (sum(1 for r in res if r[1]), len(res))]


def main(argv):
    bank = fpdb.Bank()
    if argv and argv[0] == "--all":
        ids = sorted(f[:-3] for f in os.listdir(BRUTE_DIR) if f.endswith(".py"))
        bad = 0
        for pid in ids:
            ok, lines = audit(bank, pid)
            if not ok:
                bad += 1
                print("DISAGREE %s\n  %s" % (pid, "\n  ".join(lines[:6])))
        print("%d problems with a brute, %d disagree" % (len(ids), bad))
        return 1 if bad else 0
    pid = argv[0]
    ok, lines = audit(bank, pid, argv[1] if len(argv) > 1 else None)
    print(("ok   " if ok else "FAIL ") + pid)
    for l in lines:
        print("  " + l)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
