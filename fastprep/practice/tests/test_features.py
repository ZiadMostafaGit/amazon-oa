"""Login, rename healing, large Submit tests, Today, drills and mock OAs."""
import os, sys, tempfile, unittest

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import auth, bigcases, fpdb, priority, progress, solutions, today  # noqa: E402


class Headers(dict):
    def get(self, k, d=None):
        return super().get(k, d)


class TestAuth(unittest.TestCase):
    def setUp(self):
        self.old = os.environ.get("FP_PASSWORD")

    def tearDown(self):
        if self.old is None:
            os.environ.pop("FP_PASSWORD", None)
        else:
            os.environ["FP_PASSWORD"] = self.old

    def test_open_without_a_password(self):
        os.environ.pop("FP_PASSWORD", None)
        self.assertTrue(auth.signed_in(Headers()))

    def test_cookie_must_match_the_password(self):
        os.environ["FP_PASSWORD"] = "pw1"
        good = "fp_auth=" + auth._token()
        self.assertTrue(auth.signed_in(Headers({"Cookie": "a=b; " + good})))
        self.assertFalse(auth.signed_in(Headers({"Cookie": "fp_auth=nope"})))
        self.assertFalse(auth.signed_in(Headers()))
        os.environ["FP_PASSWORD"] = "pw2"                 # a new password signs everyone out
        self.assertFalse(auth.signed_in(Headers({"Cookie": good})))

    def test_login_page_and_health_stay_open(self):
        self.assertTrue(auth.allowed("/login"))
        self.assertTrue(auth.allowed("/api/health"))
        self.assertFalse(auth.allowed("/api/run"))


class TestHeal(unittest.TestCase):
    def test_renamed_entry_point_is_aliased(self):
        code = "def helper(x):\n    return x\n\ndef solve(a):\n    return helper(a)\n"
        healed = solutions.heal(code, "groupAnagrams")
        ns = {}
        exec(healed, ns)
        self.assertEqual(ns["groupAnagrams"](3), 3)

    def test_untouched_when_the_name_exists(self):
        code = "def f(a):\n    return a\n"
        self.assertEqual(solutions.heal(code, "f"), code)


class TestBigCases(unittest.TestCase):
    def test_size_from_constraints(self):
        self.assertEqual(bigcases.target_size({"constraints": "1 <= n <= 10^5"}), 50_000)
        self.assertEqual(bigcases.target_size({"constraints": "1 <= n <= 20"}), 0)

    def test_scaling_keeps_the_shape(self):
        inputs = [{"name": "nums", "type": "int[]", "rawValue": "[3, 1, 2]"},
                  {"name": "n", "type": "int", "rawValue": "3"}]
        big = bigcases.scale_case(inputs, 1000)
        import json
        nums = json.loads(big[0]["rawValue"])
        self.assertEqual(sorted(nums), list(range(1, 1001)))      # a permutation stays one
        self.assertEqual(big[1]["rawValue"], "1000")               # n follows the length

    def test_sorted_stays_sorted(self):
        import json
        big = bigcases.scale_case([{"name": "a", "type": "int[]", "rawValue": "[1, 4, 4, 9]"}], 500)
        a = json.loads(big[0]["rawValue"])
        self.assertEqual(a, sorted(a))
        self.assertEqual(len(a), 500)


class TestToday(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.bank = fpdb.Bank()
        cls.tmp = tempfile.mkdtemp()
        cls.prog = progress.Progress(os.path.join(cls.tmp, "p.db"))

    def test_today_draws_the_whole_plan_week_by_week(self):
        t = today.today(self.bank, self.prog)
        self.assertEqual(sum(w["total"] for w in t["weeks"]), t["planTotal"])
        self.assertEqual(sum(w["solved"] for w in t["weeks"]), t["planDone"])
        self.assertEqual([w["week"] for w in t["weeks"]], sorted(w["week"] for w in t["weeks"]))

    def test_today_has_a_plan_and_topics(self):
        t = today.today(self.bank, self.prog)
        self.assertTrue(t["plan"])
        self.assertTrue(t["topics"])
        self.assertIn("reviews", t)

    def test_drill_has_the_answer_among_four_options(self):
        q = today.drill(self.bank)
        self.assertIn(q["answer"], [o["slug"] for o in q["options"]])
        self.assertEqual(len(q["options"]), 4)
        self.assertTrue(q["statement"])

    def test_mock_picks_two_unsolved_problems(self):
        m = today.mock(self.bank, self.prog)
        self.assertEqual(len(m["problems"]), 2)
        self.assertEqual(m["minutes"], 90)


class TestPriority(unittest.TestCase):
    def test_tier_one_fresh_frequent_beats_unknown_stale(self):
        import datetime as dt
        tier = {"amazon": "1"}
        w = {"1": 1.0, "2": .7, "other": .35}
        today = dt.date(2026, 11, 30)
        hot = dict(company="Amazon", seen_count=12, last_seen_max="2026-11-20",
                   problem_types='["OA"]', employment_types='["NEW GRAD"]', target_roles='["software_engineer"]')
        cold = dict(company="Nobody Inc", seen_count=1, last_seen_max="2024-01-01",
                    problem_types='["ONSITE INTERVIEW"]', employment_types='[]', target_roles='["quant"]')
        a, why = priority.score_row(hot, tier, w, 3, today)
        b, _ = priority.score_row(cold, tier, w, 1, today)
        self.assertGreater(a, 85)
        self.assertLess(b, 35)
        self.assertIn("asked at 3 companies", why)

    def test_bank_sorts_by_priority_by_default(self):
        bank = fpdb.Bank()
        items = bank.query({}, limit=20)["items"]
        scores = [i["priority"] for i in items]
        self.assertEqual(scores, sorted(scores, reverse=True))
        self.assertTrue(bank.detail(items[0]["id"])["priorityWhy"])


class TestHfSync(unittest.TestCase):
    def test_push_then_restore_round_trip(self):
        import shutil, subprocess
        import hfsync
        if not shutil.which("git"):
            self.skipTest("no git")
        tmp = tempfile.mkdtemp()
        bare = os.path.join(tmp, "backup.git")
        subprocess.run(["git", "init", "-q", "--bare", bare], check=True)
        old = (hfsync.REPO, hfsync.TOKEN, hfsync._remote)
        hfsync.REPO, hfsync.TOKEN = "me/backups", "tok"
        hfsync._remote = lambda: bare
        try:
            db = os.path.join(tmp, "a", "progress.db")
            os.makedirs(os.path.dirname(db))
            p = progress.Progress(db)
            p.update("x-problem", status="solved")
            pusher = hfsync.Pusher(db)
            self.assertTrue(pusher.push(force=True).startswith("pushed"), pusher.status)
            self.assertEqual(pusher.push(), "unchanged")
            # a fresh disk: restore brings the solve back
            db2 = os.path.join(tmp, "b", "progress.db")
            self.assertEqual(hfsync.restore(db2), "restored from live")
            self.assertEqual(progress.Progress(db2).get("x-problem")["status"], "solved")
        finally:
            hfsync.REPO, hfsync.TOKEN, hfsync._remote = old


if __name__ == "__main__":
    unittest.main()
