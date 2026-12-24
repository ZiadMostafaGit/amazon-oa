"""The bank under concurrent requests: the problem list sorted by priority
(SQL calling Python's fp_priority) at the same time as other queries.

With one connection shared by every thread this deadlocked: the list's query
held the connection waiting for the GIL, the other thread held the GIL
waiting for the connection, and every other thread - the server's accept
loop included - waited for the GIL. The site answered nothing (2026-12-16).

A deadlock holds the GIL, so it would freeze this test process too: the load
runs in a child process with a timeout."""

import os
import subprocess
import sys
import unittest

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

LOAD = r"""
import sys, threading
sys.path.insert(0, %r)
import fpdb
bank = fpdb.Bank()
done = {"list": 0, "facets": 0, "detail": 0}
ids = bank.all_ids()[:50]
def run(key, fn):
    for _ in range(40):
        fn()
        done[key] += 1
work = [("list", lambda: bank.query({}, sort="priority", limit=50)),
        ("list", lambda: bank.query({}, sort="priority", limit=20, offset=100)),
        ("facets", bank.facets),
        ("detail", lambda: [bank.detail(i) for i in ids[:5]])]
ts = [threading.Thread(target=run, args=w) for w in work]
for t in ts: t.start()
for t in ts: t.join()
print(done)
"""


SEARCHES = r"""
import sys, threading
sys.path.insert(0, %r)
import fpdb
bank = fpdb.Bank()
want = {q: bank._search_ids(q) for q in ("island", "heap", "word search", "array")}
wrong = []
def run(q):
    for _ in range(150):
        try:
            if bank._search_ids(q) != want[q]:
                wrong.append(q + ": different results")
        except Exception as e:
            wrong.append(q + ": " + repr(e))
ts = [threading.Thread(target=run, args=(q,)) for q in want for _ in range(2)]
for t in ts: t.start()
for t in ts: t.join()
print("wrong", len(wrong), wrong[:3])
"""


PROGRESS_RACE = r"""
import sys, tempfile, threading, os
sys.path.insert(0, %r)
import progress
p = progress.Progress(os.path.join(tempfile.mkdtemp(), "p.db"))
wrong = []
def run(n):
    for i in range(120):
        pid = "problem-%%d-%%d" %% (n, i)
        try:
            p.update(pid, status="solved", notes="n")
            if p.get(pid)["status"] != "solved": wrong.append(pid + " lost")
            p.save_submission(pid, "python", "pass", 1, 2)
            p.all(); p.stats(); p.reviews()
        except Exception as e:
            wrong.append(repr(e))
ts = [threading.Thread(target=run, args=(n,)) for n in range(8)]
for t in ts: t.start()
for t in ts: t.join()
n = sum(1 for v in p.all().values() if v["status"] == "solved")
print("wrong", len(wrong), "kept", n, wrong[:3])
"""


class TestConcurrentRequests(unittest.TestCase):
    def test_saving_progress_from_many_requests_at_once(self):
        """One connection serves every request thread; unguarded, it answered 500."""
        out = subprocess.run([sys.executable, "-c", PROGRESS_RACE % HERE], capture_output=True,
                             text=True, timeout=120)
        self.assertEqual(out.returncode, 0, out.stderr[-2000:])
        self.assertIn("wrong 0 kept 960", out.stdout)

    def test_searches_at_the_same_time_do_not_break_each_other(self):
        """The palette and the list searching together answered 500, or nothing."""
        out = subprocess.run([sys.executable, "-c", SEARCHES % HERE], capture_output=True,
                             text=True, timeout=120)
        self.assertEqual(out.returncode, 0, out.stderr[-2000:])
        self.assertIn("wrong 0 ", out.stdout)

    def test_priority_list_alongside_other_queries_does_not_deadlock(self):
        try:
            out = subprocess.run([sys.executable, "-c", LOAD % HERE], capture_output=True,
                                 text=True, timeout=120)
        except subprocess.TimeoutExpired:
            self.fail("the bank deadlocked under concurrent queries")
        self.assertEqual(out.returncode, 0, out.stderr[-2000:])
        self.assertIn("'list': 80", out.stdout)

    def test_each_thread_has_its_own_connection(self):
        sys.path.insert(0, HERE)
        import threading
        import fpdb
        bank = fpdb.Bank()
        seen = []
        t = threading.Thread(target=lambda: seen.append(bank.conn))
        t.start()
        t.join()
        self.assertIsNot(seen[0], bank.conn)
        self.assertIs(bank.conn, bank.conn)


if __name__ == "__main__":
    unittest.main()
