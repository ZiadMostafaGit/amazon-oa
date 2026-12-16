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


class TestConcurrentRequests(unittest.TestCase):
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
