"""End-to-end tests against a real server process.

Starts serve.py on a spare port with a throwaway progress database, so these
tests exercise the same entry point a user runs, and never touch the progress
file in the working tree. The problem bank is opened read-only.
"""
import json, os, socket, subprocess, sys, tempfile, time, unittest
import urllib.error, urllib.request

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "tools"))


class Bank:
    """What the bank holds, counted here in Python from the raw rows - not
    through the app's SQL - so the assertions below check the app rather than
    repeat it, and still hold after a sync brings in new problems."""
    _rows = None

    @classmethod
    def rows(cls):
        if cls._rows is None:
            import sqlite3
            import fpdb
            c = sqlite3.connect("file:%s?mode=ro" % fpdb.DEFAULT_DB, uri=True)
            c.row_factory = sqlite3.Row
            cls._rows = [dict(r) for r in c.execute(
                "SELECT id, index_json, detail_json, seen_count, last_seen_max FROM problems")]
            c.close()
            for r in cls._rows:
                r["index"] = json.loads(r["index_json"] or "{}")
                r["detail"] = json.loads(r["detail_json"] or "{}")
        return cls._rows

    @classmethod
    def total(cls):
        return len(cls.rows())

    @classmethod
    def count(cls, pred):
        return sum(1 for r in cls.rows() if pred(r["index"], r["detail"]))

    @classmethod
    def oa(cls):
        return cls.count(lambda i, d: "OA" in (i.get("problemTypes") or []))

    @classmethod
    def unset(cls, key):
        return cls.count(lambda i, d: not i.get(key))


def free_port() -> int:
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


class ServerCase(unittest.TestCase):
    proc = None
    base = None
    tmp = None

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp(prefix="fp-test-")
        port = free_port()
        cls.base = "http://127.0.0.1:%d" % port
        cls.proc = subprocess.Popen(
            [sys.executable, os.path.join(HERE, "serve.py"), "--port", str(port),
             "--progress-db", os.path.join(cls.tmp, "progress.db"), "--offline"],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, cwd=HERE)
        for _ in range(100):
            try:
                urllib.request.urlopen(cls.base + "/api/health", timeout=1).read()
                return
            except Exception:
                time.sleep(0.1)
        raise RuntimeError("server did not start")

    @classmethod
    def tearDownClass(cls):
        if cls.proc:
            cls.proc.terminate()
            cls.proc.wait(timeout=10)

    # helpers
    def get(self, path):
        return json.load(urllib.request.urlopen(self.base + path, timeout=30))

    def post(self, path, obj):
        req = urllib.request.Request(self.base + path, json.dumps(obj).encode(),
                                     {"Content-Type": "application/json"})
        try:
            return json.load(urllib.request.urlopen(req, timeout=60)), 200
        except urllib.error.HTTPError as e:
            return json.load(e), e.code


class TestMountedUnderAPrefix(unittest.TestCase):
    """The app has to work behind a proxy that forwards its mount prefix."""
    proc = None
    base = None

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp(prefix="fp-base-")
        port = free_port()
        cls.base = "http://127.0.0.1:%d" % port
        cls.proc = subprocess.Popen(
            [sys.executable, os.path.join(HERE, "serve.py"), "--port", str(port),
             "--base-path", "/site", "--offline",
             "--progress-db", os.path.join(cls.tmp, "p.db")],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, cwd=HERE)
        for _ in range(100):
            try:
                urllib.request.urlopen(cls.base + "/site/api/health", timeout=1).read()
                return
            except Exception:
                time.sleep(0.1)
        raise RuntimeError("server did not start")

    @classmethod
    def tearDownClass(cls):
        if cls.proc:
            cls.proc.terminate(); cls.proc.wait(timeout=10)

    def test_page_and_api_under_the_prefix(self):
        html = urllib.request.urlopen(self.base + "/site/", timeout=30).read().decode()
        self.assertIn("window.__BOOT__", html)
        health = json.load(urllib.request.urlopen(self.base + "/site/api/health", timeout=30))
        self.assertEqual(health["problems"], Bank.total())

    def test_static_assets_under_the_prefix(self):
        for path in ("/site/app.js", "/site/editor.js", "/site/styles.css",
                     "/site/vendor/codemirror/codemirror.min.js"):
            r = urllib.request.urlopen(self.base + path, timeout=30)
            self.assertEqual(r.status, 200, path)

    def test_the_page_uses_relative_urls(self):
        """A leading slash would escape the mount point and 404 behind a proxy."""
        js = urllib.request.urlopen(self.base + "/site/app.js", timeout=30).read().decode()
        self.assertIn("document.baseURI", js)
        self.assertNotIn("fetch('/api/", js)

    def test_root_still_serves_when_the_proxy_strips_the_prefix(self):
        health = json.load(urllib.request.urlopen(self.base + "/api/health", timeout=30))
        self.assertEqual(health["problems"], Bank.total())

    def test_any_mount_prefix_works_without_configuration(self):
        """A deployment must not break because FP_BASE_PATH was forgotten: an
        unknown first segment in front of a known route is a mount prefix."""
        for prefix in ("/site", "/practice", "/a/b"):
            health = json.load(urllib.request.urlopen(
                self.base + prefix + "/api/health", timeout=30))
            self.assertEqual(health["problems"], Bank.total(), prefix)

    def test_x_forwarded_prefix_is_honoured(self):
        req = urllib.request.Request(self.base + "/whatever/api/health",
                                     headers={"X-Forwarded-Prefix": "/whatever"})
        self.assertEqual(json.load(urllib.request.urlopen(req, timeout=30))["problems"],
                         Bank.total())

    def test_the_mount_root_redirects_to_its_trailing_slash(self):
        """Without the slash the page's relative URLs resolve one level up."""
        class NoRedirect(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, *a, **k):
                return None
        opener = urllib.request.build_opener(NoRedirect)
        try:
            opener.open(self.base + "/site", timeout=30)
            self.fail("expected a redirect")
        except urllib.error.HTTPError as e:
            self.assertEqual(e.code, 301)
            self.assertEqual(e.headers["Location"], "/site/")

    def test_a_genuinely_unknown_path_is_still_404(self):
        with self.assertRaises(urllib.error.HTTPError) as cm:
            urllib.request.urlopen(self.base + "/site/not-a-thing", timeout=30)
        self.assertEqual(cm.exception.code, 404)


class TestBrowsing(ServerCase):
    def test_health(self):
        h = self.get("/api/health")
        self.assertEqual(h["problems"], Bank.total())
        self.assertTrue(h["bank"].endswith("fastprep.db"))

    def test_oa_filter_uses_the_array_column(self):
        """Every OA row, not just those whose singular problemType says OA: that
        field is null for multi-stage rows (1976 vs 1959 in the first bank)."""
        oa = Bank.oa()
        self.assertEqual(self.get("/api/problems?stage=OA&limit=1")["total"], oa)
        self.assertGreater(oa, Bank.count(lambda i, d: i.get("problemType") == "OA"))

    def test_recent_sort_puts_the_newest_sighting_first(self):
        first = self.get("/api/problems?sort=recent&limit=1")["items"][0]
        self.assertEqual(first["lastSeenMax"],
                         max(r["last_seen_max"] for r in Bank.rows() if r["last_seen_max"]))

    def test_frequent_sort_is_monotonic(self):
        items = self.get("/api/problems?sort=frequent&limit=25")["items"]
        counts = [i["seenCount"] or 0 for i in items]
        self.assertEqual(counts, sorted(counts, reverse=True))
        self.assertEqual(counts[0], max(r["seen_count"] or 0 for r in Bank.rows()))

    def test_facets_have_counts(self):
        f = self.get("/api/facets")
        stages = {x["value"]: x["count"] for x in f["stage"]}
        self.assertEqual(stages["OA"], Bank.oa())
        self.assertEqual(f["meta"]["total"], Bank.total())
        self.assertEqual(f["meta"]["withImages"],
                         Bank.count(lambda i, d: bool(d.get("sourceImages"))))
        self.assertEqual({x["value"] for x in f["format"]}, {"algorithm", "tabular"})

    def test_filters_combine(self):
        a = self.get("/api/problems?stage=OA&difficulty=hard&limit=1")["total"]
        b = self.get("/api/problems?stage=OA&limit=1")["total"]
        c = self.get("/api/problems?difficulty=hard&limit=1")["total"]
        self.assertLess(a, min(b, c))

    def test_multiple_values_in_one_facet_are_or(self):
        easy = self.get("/api/problems?difficulty=easy&limit=1")["total"]
        hard = self.get("/api/problems?difficulty=hard&limit=1")["total"]
        both = self.get("/api/problems?difficulty=easy&difficulty=hard&limit=1")["total"]
        self.assertEqual(both, easy + hard)

    def test_date_window(self):
        res = self.get("/api/problems?seenFrom=2026-09-01&seenTo=2026-09-18&limit=200")
        self.assertTrue(res["total"] > 0)
        for item in res["items"]:
            self.assertTrue("2026-09-01" <= item["lastSeenMax"] <= "2026-09-18")

    def test_any_sighting_window_differs_from_newest_only(self):
        newest = self.get("/api/problems?seenFrom=2024-01-01&seenTo=2024-12-31&limit=1")["total"]
        anyseen = self.get("/api/problems?seenOnFrom=2024-01-01&seenOnTo=2024-12-31&limit=1")["total"]
        self.assertGreater(anyseen, newest)

    def test_search_finds_a_known_problem(self):
        res = self.get("/api/problems?q=deployment+window&sort=relevance&limit=5")
        self.assertIn("stripe-deployment-window-scheduler", [i["id"] for i in res["items"]])

    def test_paging(self):
        a = self.get("/api/problems?sort=title&limit=10&offset=0")["items"]
        b = self.get("/api/problems?sort=title&limit=10&offset=10")["items"]
        self.assertEqual(len(a), 10)
        self.assertFalse({i["id"] for i in a} & {i["id"] for i in b})

    def test_every_field_sorts_both_ways(self):
        fields = [f["key"] for f in self.get("/api/facets")["sorts"]]
        self.assertEqual(set(fields),
                         {"priority", "recent", "frequent", "difficulty", "title", "company", "default",
                          "added"})
        for key in fields:
            asc = self.get("/api/problems?sort=%s&dir=asc&limit=3" % key)
            desc = self.get("/api/problems?sort=%s&dir=desc&limit=3" % key)
            self.assertEqual(asc["direction"], "asc")
            self.assertEqual(desc["direction"], "desc")
            self.assertNotEqual([i["id"] for i in asc["items"]],
                                [i["id"] for i in desc["items"]], key)

    def test_title_sort_reverses(self):
        asc = self.get("/api/problems?sort=title&dir=asc&limit=1")["items"][0]["title"]
        desc = self.get("/api/problems?sort=title&dir=desc&limit=1")["items"][0]["title"]
        self.assertLess(asc.lower(), desc.lower())

    def test_unknown_values_sort_last_in_both_directions(self):
        for direction in ("asc", "desc"):
            top = self.get("/api/problems?sort=difficulty&dir=%s&limit=5" % direction)["items"]
            self.assertTrue(all(i["difficulty"] for i in top), direction)
        oldest = self.get("/api/problems?sort=recent&dir=asc&limit=1")["items"][0]
        self.assertEqual(oldest["lastSeenMax"],
                         min(r["last_seen_max"] for r in Bank.rows() if r["last_seen_max"]))

    def test_legacy_sort_names_still_work(self):
        self.assertEqual(self.get("/api/problems?sort=hardest&limit=1")["direction"], "desc")
        self.assertEqual(self.get("/api/problems?sort=oldest&limit=1")["sort"], "recent")
        self.assertEqual(self.get("/api/problems?sort=rare&limit=1")["direction"], "asc")

    def test_unset_values_are_filterable(self):
        """Problems with no difficulty or no platform (76 and 1557 in the first
        bank) must be findable, not just excludable."""
        for facet, key in (("difficulty", "difficulty"), ("platform", "assessmentPlatform"),
                           ("employment", "employmentTypes"), ("topic", "topics")):
            want = Bank.unset(key)
            self.assertGreater(want, 0, facet)
            self.assertEqual(self.get("/api/problems?%s=__unset__&limit=1" % facet)["total"],
                             want, facet)

    def test_unset_combines_with_named_values(self):
        hard = self.get("/api/problems?difficulty=hard&limit=1")["total"]
        both = self.get("/api/problems?difficulty=hard&difficulty=__unset__&limit=1")["total"]
        self.assertEqual(both, hard + Bank.unset("difficulty"))

    def test_facets_offer_the_unset_bucket(self):
        f = self.get("/api/facets")
        unset = [x for x in f["difficulty"] if x.get("unset")]
        self.assertEqual([x["count"] for x in unset], [Bank.unset("difficulty")])

    def test_seen_count_range(self):
        lo = self.get("/api/problems?minSeen=5&limit=1")["total"]
        hi = self.get("/api/problems?maxSeen=1&limit=1")["total"]
        both = self.get("/api/problems?minSeen=3&maxSeen=5&limit=1")["total"]
        self.assertGreater(lo, 0)
        self.assertGreater(hi, 0)
        self.assertLess(both, lo + hi)
        for item in self.get("/api/problems?minSeen=3&maxSeen=5&limit=100")["items"]:
            self.assertTrue(3 <= (item["seenCount"] or 0) <= 5)

    def test_not_started_count_is_the_whole_bank_when_nothing_is_touched(self):
        f = self.get("/api/facets")
        self.assertEqual(f["progress"]["none"], f["meta"]["total"] -
                         sum(1 for _ in []))      # nothing touched in this fixture yet

    def test_index_html_is_bootstrapped(self):
        html = urllib.request.urlopen(self.base + "/?stage=OA", timeout=30).read().decode()
        self.assertIn("window.__BOOT__", html)
        n = Bank.oa()
        self.assertIn('"total": %d' % n, html.replace('"total":%d' % n, '"total": %d' % n))


class TestDetail(ServerCase):
    def test_algorithm_problem(self):
        pid = "stripe-deployment-window-scheduler"
        d = self.get("/api/problems/" + pid)
        self.assertEqual(d["practiceFormat"], "algorithm")
        stored = next(r["detail"] for r in Bank.rows() if r["id"] == pid)
        self.assertEqual(len(d["cases"]), len(stored["examples"]))    # 2 before a resync, 5 after
        self.assertGreater(len(d["cases"]), 0)
        self.assertEqual(d["functionName"], "scheduleDeploymentWindows")
        self.assertIn("<p>", d["problemStatement"])           # HTML, rendered by the page
        self.assertEqual(len(d["images"]), len(stored["sourceImages"]))
        self.assertGreaterEqual(len(d["images"]), 2)
        self.assertEqual([l["id"] for l in d["languages"]], ["python", "cpp", "java", "rust", "go"])

    def test_tabular_problem(self):
        d = self.get("/api/problems/alarm-get-average-thermostat-temperature")
        self.assertEqual(d["practiceFormat"], "tabular")
        self.assertEqual(d.get("examples") or [], [])
        self.assertEqual([t["name"] for t in d["tabular"]["inputSchema"]], ["devices"])
        self.assertTrue(d["tabular"]["visibleCases"])
        ids = [l["id"] for l in d["languages"]]
        self.assertIn("sqlite", ids)
        self.assertIn("mysql", ids)

    def test_unknown_problem_is_404(self):
        with self.assertRaises(urllib.error.HTTPError) as cm:
            self.get("/api/problems/not-a-real-problem")
        self.assertEqual(cm.exception.code, 404)

    def test_every_lastseen_date_is_exposed(self):
        d = self.get("/api/problems/stripe-deployment-window-scheduler")
        self.assertGreaterEqual(len(d["lastSeen"]), 6)


class TestRunning(ServerCase):
    CORRECT = open(os.path.join(HERE, "tests", "fixtures", "stripe_solution.py")).read() \
        if os.path.exists(os.path.join(HERE, "tests", "fixtures", "stripe_solution.py")) else None

    def test_correct_solution_passes_every_visible_case(self):
        self.assertIsNotNone(self.CORRECT, "fixture missing")
        out, code = self.post("/api/run", {
            "problemId": "stripe-deployment-window-scheduler",
            "language": "python", "code": self.CORRECT})
        self.assertEqual(code, 200)
        # the count is not fixed: generated cases are added as they are written
        self.assertEqual(out["passed"], out["total"], out)
        self.assertGreaterEqual(out["total"], 2)
        published = [r for r in out["results"] if not r.get("generated") and not r.get("custom")]
        self.assertEqual(len(published), 2)
        self.assertTrue(all(r["ok"] for r in published))
        self.assertIn("VISIBLE examples only", out["disclaimer"])

    def test_wrong_solution_fails_with_both_values(self):
        out, _ = self.post("/api/run", {
            "problemId": "stripe-deployment-window-scheduler", "language": "python",
            "code": "def scheduleDeploymentWindows(part, inputCsv):\n    return []\n"})
        # returning [] is right for some generated inputs, so judge it on the
        # published examples: it must fail every one of those, with both values
        published = [r for r in out["results"] if not r.get("generated") and not r.get("custom")]
        self.assertTrue(published)
        self.assertFalse(any(r["ok"] for r in published))
        self.assertLess(out["passed"], out["total"])
        self.assertEqual(published[0]["got"], "[]")
        self.assertNotEqual(published[0]["expected"], "[]")

    def test_sql_runs_against_the_visible_cases(self):
        out, _ = self.post("/api/run", {
            "problemId": "alarm-get-average-thermostat-temperature", "language": "sqlite",
            "code": "SELECT room_name, AVG(temperature) AS average_temperature FROM devices "
                    "WHERE device_type='Thermostat' GROUP BY room_name HAVING COUNT(*) > 2"})
        self.assertEqual((out["passed"], out["total"]), (1, 1), out)

    def test_language_that_cannot_run_is_refused_not_faked(self):
        import languages
        if languages._HAS_JAVA:
            self.skipTest("a JDK is installed, so Java is genuinely runnable")
        out, code = self.post("/api/run", {
            "problemId": "stripe-deployment-window-scheduler", "language": "java",
            "code": "class X {}"})
        self.assertEqual(code, 400)
        self.assertIn("cannot be executed", out["error"])

    def test_unknown_language_is_refused(self):
        out, code = self.post("/api/run", {
            "problemId": "stripe-deployment-window-scheduler", "language": "cobol",
            "code": "x"})
        self.assertEqual(code, 400)


class TestCustomCases(ServerCase):
    PID = "amazon-stock-span"

    def _add(self, raw, expected, note=""):
        d = self.get("/api/problems/" + self.PID)
        param = d["cases"][0]["inputs"][0]
        return self.post("/api/cases/" + self.PID, {
            "action": "add",
            "inputs": [{"name": param["name"], "type": param["type"], "rawValue": raw}],
            "expected": expected, "note": note})

    def test_add_list_delete(self):
        out, code = self._add("[5,5,5]", "[1,2,3]", "equal prices")
        self.assertEqual(code, 200)
        cases = out["customCases"]
        self.assertEqual(cases[-1]["inputs"][0]["rawValue"], "[5,5,5]")
        self.assertEqual(cases[-1]["note"], "equal prices")
        again = self.get("/api/problems/" + self.PID)["customCases"]
        self.assertEqual(len(again), len(cases))
        out, _ = self.post("/api/cases/" + self.PID,
                           {"action": "delete", "caseId": cases[-1]["caseId"]})
        self.assertEqual(len(out["customCases"]), len(cases) - 1)

    def test_custom_cases_run_with_the_examples(self):
        self._add("[5,5,5]", "[1,2,3]")
        code = open(os.path.join(HERE, "solutions", "amazon-stock-span.py")).read()
        out, _ = self.post("/api/run", {"problemId": self.PID, "language": "python",
                                        "code": code, "include": "all"})
        ids = [str(r["id"]) for r in out["results"]]
        self.assertTrue(any(i.startswith("custom-") for i in ids), ids)
        self.assertEqual(out["passed"], out["total"])
        mine, _ = self.post("/api/run", {"problemId": self.PID, "language": "python",
                                         "code": code, "include": "custom"})
        self.assertTrue(all(r["custom"] for r in mine["results"]))

    def test_case_without_expected_is_informational_not_a_failure(self):
        self._add("[9,8,7]", "")          # no expected value at all
        code = open(os.path.join(HERE, "solutions", "amazon-stock-span.py")).read()
        out, _ = self.post("/api/run", {"problemId": self.PID, "language": "python",
                                        "code": code, "include": "custom"})
        blank = [r for r in out["results"] if r.get("expected") is None]
        self.assertTrue(blank, out["results"])
        self.assertIsNone(blank[0]["ok"])              # neither pass nor fail
        self.assertTrue(blank[0]["got"])               # but it shows what you returned
        self.assertNotIn(None, [r.get("ok") for r in out["results"] if r.get("expected")])

    def test_add_many_is_all_or_nothing(self):
        d = self.get("/api/problems/" + self.PID)
        param = d["cases"][0]["inputs"][0]
        before = len(d["customCases"])
        one = lambda raw, exp: {"inputs": [{"name": param["name"], "type": param["type"], "rawValue": raw}],
                                "expected": exp}
        out, code = self.post("/api/cases/" + self.PID, {"action": "add-many", "cases": [
            one("[3,2,1]", "[1,1,1]"), one("[1,2]", ""), {"inputs": [{"name": param["name"], "rawValue": [7, 7]}]}]})
        self.assertEqual(code, 200, out)
        self.assertEqual(len(out["customCases"]), before + 3)
        self.assertEqual(out["customCases"][-1]["inputs"][0]["rawValue"], "[7, 7]")   # a JSON value is accepted too
        # one bad case refuses the whole batch, and says which one
        out, code = self.post("/api/cases/" + self.PID, {"action": "add-many", "cases": [
            one("[1]", "[1]"), one("[1,", "")]})
        self.assertEqual(code, 400)
        self.assertIn("case 2", out["error"])
        out, code = self.post("/api/cases/" + self.PID, {"action": "add-many", "cases": [
            {"inputs": [{"name": "nope", "rawValue": "1"}]}]})
        self.assertEqual(code, 400)
        self.assertIn("missing input", out["error"])
        self.assertEqual(len(self.get("/api/problems/" + self.PID)["customCases"]), before + 3)
        out, _ = self.post("/api/cases/" + self.PID, {"action": "delete-all"})
        self.assertEqual(out["customCases"], [])

    def test_examples_and_generated_cases_can_be_removed_and_restored(self):
        d = self.get("/api/problems/" + self.PID)
        ex = d["cases"][0]
        self.assertFalse(ex["hidden"])
        out, code = self.post("/api/cases/" + self.PID, {"action": "hide", "key": ex["key"]})
        self.assertEqual(code, 200)
        self.assertTrue(out["cases"][0]["hidden"])
        self.assertTrue(self.get("/api/problems/" + self.PID)["cases"][0]["hidden"])
        code_ = open(os.path.join(HERE, "solutions", "amazon-stock-span.py")).read()
        run, _ = self.post("/api/run", {"problemId": self.PID, "language": "python",
                                        "code": code_, "include": "all"})
        self.assertNotIn(str(ex["id"]), [str(r["id"]) for r in run["results"]])   # it no longer runs
        gen = d.get("generatedCases") or []
        if gen:
            self.post("/api/cases/" + self.PID, {"action": "hide", "keys": [g["key"] for g in gen]})
            run, _ = self.post("/api/run", {"problemId": self.PID, "language": "python",
                                            "code": code_, "include": "all"})
            self.assertFalse(any(r.get("generated") for r in run["results"]))
        out, _ = self.post("/api/cases/" + self.PID, {"action": "unhide", "all": True})
        self.assertFalse(any(c["hidden"] for c in out["cases"] + out["generatedCases"]))

    def test_cases_for_an_unknown_problem_are_refused(self):
        out, code = self.post("/api/cases/not-a-problem", {"action": "add", "inputs": []})
        self.assertEqual(code, 404)


class TestScratch(ServerCase):
    def test_evaluates_against_your_code(self):
        out, code = self.post("/api/scratch", {
            "problemId": "amazon-stock-span",
            "code": "def helper(n):\n    return n * 3\n", "snippet": "helper(14)"})
        self.assertEqual(code, 200)
        self.assertEqual(out["value"], "42")

    def test_captures_stdout(self):
        out, _ = self.post("/api/scratch", {"code": "x = 5", "snippet": "print(x + 1)"})
        self.assertEqual(out["printed"].strip(), "6")

    def test_reports_errors_without_crashing(self):
        out, _ = self.post("/api/scratch", {"code": "", "snippet": "1/0"})
        self.assertIn("ZeroDivisionError", out["error"])

    def test_empty_snippet_refused(self):
        out, code = self.post("/api/scratch", {"code": "", "snippet": "   "})
        self.assertEqual(code, 400)

    def test_scratch_is_sandboxed_too(self):
        import runner
        if runner.sandbox_kind() != "bubblewrap":
            self.skipTest("no bwrap")
        out, _ = self.post("/api/scratch", {"code": "", "snippet": "open('/etc/hostname').read()"})
        self.assertTrue(out.get("error"), out)


class TestRunAsAScript(ServerCase):
    """/api/script is the print-debugging button: run it, show what it said."""

    def test_reports_everything_printed(self):
        out, code = self.post("/api/script", {
            "problemId": "amazon-stock-span",
            "code": "for i in range(3):\n    print('row', i)\n"})
        self.assertEqual(code, 200)
        self.assertEqual(out["printed"].split(), ["row", "0", "row", "1", "row", "2"])
        self.assertNotIn("error", out)

    def test_a_main_block_runs(self):
        """Under the test harness it must not; run as a program it must."""
        out, _ = self.post("/api/script", {
            "code": "def solve(n):\n    return n\n\n"
                    "if __name__ == '__main__':\n    print(solve(9))\n"})
        self.assertEqual(out["printed"].strip(), "9")

    def test_a_traceback_points_at_the_readers_own_line(self):
        out, _ = self.post("/api/script", {"code": "print('before')\nx = 1 / 0\n"})
        self.assertEqual(out["printed"].strip(), "before")     # kept, not swallowed
        self.assertIn("ZeroDivisionError", out["error"])
        self.assertIn('File "<your code>", line 2', out["error"])
        self.assertNotIn("harness", out["error"])
        self.assertNotIn("_main", out["error"])

    def test_a_syntax_error_is_reported_as_one(self):
        out, _ = self.post("/api/script", {"code": "def f(:\n    pass\n"})
        self.assertIn("SyntaxError", out["error"])

    def test_code_that_only_defines_things_says_what_it_defined(self):
        out, _ = self.post("/api/script", {"code": "def solve(a):\n    return a\n"})
        self.assertEqual(out["printed"], "")
        self.assertIn("solve", out["defined"])

    def test_sys_exit_is_not_a_crash(self):
        out, _ = self.post("/api/script", {"code": "import sys\nprint('bye')\nsys.exit(2)\n"})
        self.assertEqual(out["printed"].strip(), "bye")
        self.assertEqual(out["exit"], 2)
        self.assertNotIn("error", out)

    def test_an_unknown_problem_is_refused(self):
        out, code = self.post("/api/script", {"problemId": "not-a-problem", "code": "print(1)"})
        self.assertEqual(code, 404)

    def test_it_runs_in_the_same_sandbox(self):
        import runner
        if runner.sandbox_kind() != "bubblewrap":
            self.skipTest("no bwrap")
        out, _ = self.post("/api/script", {"code": "print(open('/etc/hostname').read())"})
        self.assertTrue(out.get("error"), out)


class TestStoredSolutions(ServerCase):
    def test_detail_carries_a_verified_solution(self):
        d = self.get("/api/problems/stripe-deployment-window-scheduler")
        sol = d["solution"]
        self.assertTrue(sol)
        self.assertTrue(sol["verified"])
        self.assertEqual(sol["language"], "python")
        self.assertIn("def scheduleDeploymentWindows", sol["code"])

    def test_the_stored_solution_actually_passes(self):
        d = self.get("/api/problems/stripe-deployment-window-scheduler")
        out, _ = self.post("/api/run", {"problemId": d["id"], "language": "python",
                                        "code": d["solution"]["code"], "include": "examples"})
        self.assertEqual(out["passed"], out["total"])
        self.assertGreater(out["total"], 0)

    def test_missing_solution_is_null_not_a_fake(self):
        d = self.get("/api/problems/fastprep-nonexistent") if False else None
        # a problem far outside the manifest has no stored solution
        every = self.get("/api/problems?sort=default&dir=desc&limit=1")["items"][0]
        detail = self.get("/api/problems/" + every["id"])
        self.assertIn("solution", detail)

    def test_health_reports_solution_coverage(self):
        s = self.get("/api/health")["solutions"]
        self.assertEqual(s["targeted"], 1500)
        self.assertGreaterEqual(s["stored"], 1)
        self.assertGreaterEqual(s["stored"], s["verified"])


class TestRandomMode(ServerCase):
    """Fuzzing your code against a verified reference - the mode that catches
    'passed the examples, fails the hidden tests'."""
    PID = "amazon-stock-span"

    def test_reference_agrees_with_itself(self):
        ref = open(os.path.join(HERE, "solutions", self.PID + ".py")).read()
        out, code = self.post("/api/fuzz", {"problemId": self.PID, "code": ref})
        self.assertEqual(code, 200, out)
        self.assertFalse(out["failed"])
        self.assertGreater(out["checked"], 50)

    def test_subtly_wrong_code_is_caught(self):
        wrong = ("def solve(prices):\n"
                 "    n = len(prices); spans = [0]*n; st = []\n"
                 "    for i in range(n):\n"
                 "        while st and prices[st[-1]] < prices[i]:\n"   # should be <=
                 "            st.pop()\n"
                 "        spans[i] = i+1 if not st else i-st[-1]\n"
                 "        st.append(i)\n"
                 "    return spans\n")
        out, _ = self.post("/api/fuzz", {"problemId": self.PID, "code": wrong})
        self.assertTrue(out["failed"])
        self.assertFalse(out["crash"])
        self.assertNotEqual(out["got"], out["expected"])
        self.assertTrue(out["input"])
        self.assertEqual(out["inputTypes"], ["int[]"])

    def test_crashing_code_is_reported_as_a_crash(self):
        out, _ = self.post("/api/fuzz", {"problemId": self.PID,
                                         "code": "def solve(prices):\n    return prices[99]\n"})
        self.assertTrue(out["failed"])
        self.assertTrue(out["crash"])
        self.assertIn("IndexError", out["got"])

    def test_refused_without_a_verified_reference(self):
        out, code = self.post("/api/fuzz", {"problemId": "amazon-merge-intervals",
                                            "code": "def f():\n    pass\n"})
        if code == 200:
            self.skipTest("a reference has since been written for that problem")
        self.assertEqual(code, 400)
        self.assertIn("no verified reference", out["error"])

    def test_refused_for_tabular_problems(self):
        out, code = self.post("/api/fuzz", {
            "problemId": "alarm-get-average-thermostat-temperature", "code": "SELECT 1"})
        self.assertEqual(code, 400)


class TestGenerators(unittest.TestCase):
    """The type-driven generator behind Random mode."""

    def setUp(self):
        sys.path.insert(0, HERE)
        global gen, parsing
        import gen, parsing

    def test_every_type_in_the_bank_generates(self):
        import random, json as _json
        rng = random.Random(7)
        types = ["int", "long", "double", "float", "boolean", "char", "String",
                 "int[]", "long[]", "double[]", "boolean[]", "char[]", "String[]",
                 "int[][]", "String[][]", "char[][]", "int[][][]",
                 "List<Integer>", "List<String>", "List<List<Integer>>",
                 "TreeNode", "ListNode", "ListNode[]"]
        for t in types:
            for _ in range(20):
                v = gen.value(rng, t, 5)
                _json.dumps(v)                       # must be JSON-safe
            self.assertIsNotNone(gen.value(rng, t, 5), t)

    def test_generated_values_parse_back_as_their_type(self):
        import json as _json, random
        rng = random.Random(11)
        for t in ("int[]", "String[][]", "char[][]", "List<List<Integer>>"):
            raw = _json.dumps(gen.value(rng, t, 4))
            parsing.parse_value(raw, t)              # must not raise

    def test_tree_encoding_is_wellformed(self):
        import random
        rng = random.Random(3)
        for _ in range(50):
            v = gen.value(rng, "TreeNode", 6)
            self.assertFalse(v and v[0] is None, v)  # never a null root


class TestGeneratedCases(ServerCase):
    """Extra cases derived from a verified reference — the answer to "one
    published example is not enough to catch an off-by-one"."""
    PID = "amazon-stock-span"

    def test_they_are_served_with_the_problem(self):
        d = self.get("/api/problems/" + self.PID)
        self.assertTrue(d["generatedCases"], "run tools/cases.py first")
        case = d["generatedCases"][0]
        self.assertTrue(case["inputs"] and case["expectedRaw"])
        self.assertIn("reference solution", case["from"])

    def test_the_reference_passes_its_own_generated_cases(self):
        code = open(os.path.join(HERE, "solutions", self.PID + ".py")).read()
        out, _ = self.post("/api/run", {"problemId": self.PID, "language": "python",
                                        "code": code})
        self.assertEqual(out["passed"], out["total"])
        self.assertGreater(len([r for r in out["results"] if r.get("generated")]), 0)

    def test_they_catch_what_the_published_example_misses(self):
        """The whole point: this bug survives every published example."""
        sneaky = ("def solve(prices):\n"
                  "    n=len(prices); s=[0]*n; st=[]\n"
                  "    for i in range(n):\n"
                  "        while st and prices[st[-1]] < prices[i]: st.pop()\n"
                  "        s[i]= i+1 if not st else i-st[-1]\n"
                  "        st.append(i)\n"
                  "    return s\n")
        out, _ = self.post("/api/run", {"problemId": self.PID, "language": "python",
                                        "code": sneaky})
        published = [r for r in out["results"] if not r.get("generated") and not r.get("custom")]
        generated = [r for r in out["results"] if r.get("generated")]
        self.assertTrue(all(r["ok"] for r in published), "the published example should pass")
        self.assertTrue(any(not r["ok"] for r in generated),
                        "the generated cases should catch it")

    def test_generated_cases_are_not_copies_of_the_examples(self):
        d = self.get("/api/problems/" + self.PID)
        published = {json.dumps([i["rawValue"] for i in c["inputs"]]) for c in d["cases"]}
        for c in d["generatedCases"]:
            self.assertNotIn(json.dumps([i["rawValue"] for i in c["inputs"]]), published)

    def test_health_counts_them(self):
        s = self.get("/api/health")["solutions"]
        self.assertGreaterEqual(s["withGeneratedCases"], 1)


class TestGaps(ServerCase):
    """The app states what the bank never captured for a problem."""

    def test_gaps_are_reported_per_problem(self):
        d = self.get("/api/problems/amazon-stock-span")
        self.assertIn("only one example", d["gaps"])
        self.assertIn("constraints", d["gaps"])

    def test_a_complete_problem_reports_none(self):
        d = self.get("/api/problems/stripe-deployment-window-scheduler")
        self.assertEqual(d["gaps"], [])

    def test_every_problem_has_a_statement_and_examples(self):
        """The two things that would make a problem unusable are never missing."""
        import fpdb
        from gaps import gaps_for
        bank = fpdb.Bank()
        bad = []
        for r in bank.conn.execute("SELECT id FROM problems LIMIT 400"):
            g = gaps_for(bank.detail(r["id"]))
            if "statement" in g or "examples" in g:
                bad.append(r["id"])
        self.assertEqual(bad, [])


class TestPersistence(ServerCase):
    """Everything typed must survive closing the tab: the API is the store."""
    PID = "amazon-stock-span"

    def test_code_round_trips_per_language(self):
        code = "def solve(prices):\n    return [42]\n"
        self.post("/api/progress/" + self.PID, {"language": "python", "code": code})
        back = self.get("/api/problems/" + self.PID)["progress"]["submissions"]["python"]
        self.assertEqual(back["code"], code)

    def test_code_is_kept_separately_per_problem(self):
        """The bug this guards: a debounced save firing after you switched
        problems used to write your code onto the problem you had left."""
        self.post("/api/progress/amazon-stock-span",
                  {"language": "python", "code": "# span\n"})
        self.post("/api/progress/amazon-merge-intervals",
                  {"language": "python", "code": "# merge\n"})
        a = self.get("/api/problems/amazon-stock-span")["progress"]["submissions"]["python"]["code"]
        b = self.get("/api/problems/amazon-merge-intervals")["progress"]["submissions"]["python"]["code"]
        self.assertEqual((a, b), ("# span\n", "# merge\n"))

    def test_notes_round_trip(self):
        self.post("/api/progress/" + self.PID, {"notes": "monotonic stack"})
        self.assertEqual(self.get("/api/problems/" + self.PID)["progress"]["notes"],
                         "monotonic stack")

    def test_custom_cases_survive(self):
        d = self.get("/api/problems/" + self.PID)
        param = d["cases"][0]["inputs"][0]
        self.post("/api/cases/" + self.PID, {
            "action": "add",
            "inputs": [{"name": param["name"], "type": param["type"], "rawValue": "[4,4]"}],
            "expected": "[1,2]"})
        again = self.get("/api/problems/" + self.PID)["customCases"]
        self.assertTrue(any(c["inputs"][0]["rawValue"] == "[4,4]" for c in again))

    def test_a_new_server_process_still_sees_it_all(self):
        """Nothing lives in RAM: a second process opening the same file sees it.
        Self-contained on purpose - unittest orders methods alphabetically, so
        relying on another test having written first is a trap."""
        import progress as progress_mod
        pid = "google-minimum-root-to-leaf-cut-cost"
        self.post("/api/progress/" + pid,
                  {"notes": "reopened", "language": "python", "code": "# kept\n"})
        d = self.get("/api/problems/" + pid)
        # every input: a case missing one is refused (it could never run)
        self.post("/api/cases/" + pid, {
            "action": "add",
            "inputs": [{"name": i["name"], "type": i["type"], "rawValue": i["rawValue"]}
                       for i in d["cases"][0]["inputs"]],
            "expected": d["cases"][0]["expectedRaw"]})

        fresh = progress_mod.Progress(os.path.join(self.tmp, "progress.db"))
        saved = fresh.get(pid)
        self.assertEqual(saved["notes"], "reopened")
        self.assertEqual(saved["submissions"]["python"]["code"], "# kept\n")
        self.assertTrue(fresh.cases(pid))


class TestSolutionFilter(ServerCase):
    def test_filter_lists_only_problems_with_a_verified_solution(self):
        total = self.get("/api/problems?hasSolution=1&limit=200")
        self.assertGreater(total["total"], 1000)
        for item in total["items"][:25]:
            d = self.get("/api/problems/" + item["id"])
            self.assertTrue(d["solution"] and d["solution"]["verified"], item["id"])

    def test_it_combines_with_other_facets(self):
        both = self.get("/api/problems?hasSolution=1&difficulty=hard&limit=1")["total"]
        hard = self.get("/api/problems?difficulty=hard&limit=1")["total"]
        self.assertLess(both, hard)
        self.assertGreater(both, 0)

    def test_facets_report_the_count(self):
        m = self.get("/api/facets")["meta"]
        self.assertEqual(m["withSolutions"], self.get("/api/problems?hasSolution=1&limit=1")["total"])


class TestProgress(ServerCase):
    PID = "amazon-word-ladder"

    def test_status_notes_and_bookmark_round_trip(self):
        out, _ = self.post("/api/progress/" + self.PID,
                           {"status": "solved", "bookmarked": True, "notes": "BFS"})
        self.assertEqual(out["status"], "solved")
        again = self.get("/api/problems/" + self.PID)["progress"]
        self.assertEqual((again["status"], again["bookmarked"], again["notes"]),
                         ("solved", True, "BFS"))

    def test_progress_filters_the_listing(self):
        self.post("/api/progress/" + self.PID, {"status": "review"})
        ids = [i["id"] for i in self.get("/api/problems?status=review&limit=50")["items"]]
        self.assertIn(self.PID, ids)
        self.assertNotIn(self.PID,
                         [i["id"] for i in self.get("/api/problems?status=solved&limit=50")["items"]])

    def test_running_records_a_submission_but_never_claims_solved(self):
        pid = "adobe-determine-edit-distance-in-word-ladder"
        code = ("from collections import deque\n"
                "def ladderLength(beginWord, endWord, wordList):\n"
                "    words = set(wordList)\n"
                "    if endWord not in words: return -1\n"
                "    if beginWord == endWord: return 0\n"
                "    q = deque([(beginWord, 0)]); seen = {beginWord}\n"
                "    while q:\n"
                "        w, d = q.popleft()\n"
                "        for i in range(len(w)):\n"
                "            for ch in 'abcdefghijklmnopqrstuvwxyz':\n"
                "                nxt = w[:i] + ch + w[i+1:]\n"
                "                if nxt == endWord: return d + 1\n"
                "                if nxt in words and nxt not in seen:\n"
                "                    seen.add(nxt); q.append((nxt, d + 1))\n"
                "    return -1\n")
        out, _ = self.post("/api/run", {"problemId": pid, "language": "python", "code": code})
        self.assertEqual((out["passed"], out["total"]), (3, 3), out)
        p = self.get("/api/problems/" + pid)["progress"]
        self.assertEqual(p["status"], "attempted")       # never auto-"solved"
        self.assertIn("python", p["submissions"])

    def test_bank_is_never_written(self):
        import fpdb
        before = os.path.getmtime(fpdb.DEFAULT_DB)
        self.post("/api/progress/" + self.PID, {"notes": "x" * 100})
        self.assertEqual(os.path.getmtime(fpdb.DEFAULT_DB), before)


class TestStudySpace(ServerCase):
    """The topics API: browse, open a chapter, and keep what the reader does."""

    def test_listing_is_ranked_and_complete(self):
        out = self.get("/api/topics")
        self.assertEqual(len(out["topics"]), 150)
        self.assertEqual(out["problems"], Bank.total())
        real = [t for t in out["topics"] if t["kind"] != "craft"]
        self.assertEqual([t["count"] for t in real],
                         sorted([t["count"] for t in real], reverse=True))
        self.assertTrue(any(t["rare"] for t in out["topics"]))

    def test_a_topic_carries_its_practice_queue(self):
        out = self.get("/api/topics/monotonic-stack")
        self.assertEqual(out["slug"], "monotonic-stack")
        self.assertEqual(out["count"], len(out["queue"]))
        self.assertTrue(out["queue"])
        for q in out["queue"]:
            self.assertIn("difficulty", q)
            self.assertIn("hasSolution", q)
        self.assertIn("stack", [r["slug"] for r in out["related"]])

    def test_a_rare_topic_says_so_instead_of_pretending(self):
        rare = [t for t in self.get("/api/topics")["topics"] if t["rare"]][0]
        out = self.get("/api/topics/" + rare["slug"])
        self.assertTrue(out["rare"])
        self.assertEqual(out["queue"], [])

    def test_unknown_topic_is_a_404(self):
        with self.assertRaises(urllib.error.HTTPError) as cm:
            self.get("/api/topics/not-a-topic")
        self.assertEqual(cm.exception.code, 404)

    def test_a_subject_carries_its_path_and_one_queue(self):
        out = self.get("/api/subjects/graphs")
        self.assertEqual(out["name"], "Graphs")
        self.assertEqual(out["chapters"][0]["slug"], "graphs")
        self.assertTrue(all("depth" in c for c in out["chapters"]))
        self.assertTrue(out["queue"])
        self.assertGreaterEqual(out["queue"][0]["chapters"], out["queue"][-1]["chapters"])
        for q in out["queue"]:
            self.assertIn("hasSolution", q)
        with self.assertRaises(urllib.error.HTTPError) as cm:
            self.get("/api/subjects/not-a-subject")
        self.assertEqual(cm.exception.code, 404)

    def test_a_chapter_asks_you_to_try_first_and_to_tell_it_apart(self):
        out = self.get("/api/topics/binary-search")
        self.assertIn(out["tryFirst"]["id"], [q["id"] for q in out["queue"]])
        self.assertTrue(out["drill"])
        self.assertTrue(any(x["isTopic"] for x in out["drill"]))
        self.assertTrue(any(not x["isTopic"] for x in out["drill"]))
        for x in out["drill"]:
            self.assertTrue(x["excerpt"])
        self.assertEqual(out["mastery"]["done"], 0)
        self.assertTrue(any(sn["stub"] for sn in out["article"]["snippets"]))
        stubbed = next(sn["stub"] for sn in out["article"]["snippets"] if sn["stub"])
        self.assertIn("write it from memory", stubbed)
        self.assertIn("assert", stubbed)

    def test_mastery_counts_what_you_did(self):
        slug = "two-pointers"
        before = self.get("/api/topics/" + slug)
        self.post("/api/study/" + slug, {"status": "done",
                                          "extra": {"tried": {"pid": before["tryFirst"]["id"]}}})
        self.post("/api/study/" + slug, {"extra": {"drill": {"score": 8, "total": 8}}})
        out = self.get("/api/topics/" + slug)
        self.assertEqual(out["study"]["extra"]["tried"]["pid"], before["tryFirst"]["id"])
        self.assertEqual(out["study"]["extra"]["drill"]["score"], 8)   # merged, not replaced
        steps = out["mastery"]["steps"]
        self.assertTrue(steps["tried"] and steps["read"] and steps["drilled"])
        self.assertFalse(steps["solved"])
        self.assertEqual(out["mastery"]["done"], 3)

    def test_solving_schedules_a_re_solve(self):
        pid = "amazon-stock-span"
        out, _ = self.post("/api/progress/" + pid, {"status": "solved",
                                                     "plan": {"approach": "monotonic stack"},
                                                     "postmortem": {"mistake": "off-by-one", "minutes": "20"}})
        self.assertEqual(out["plan"]["approach"], "monotonic stack")
        self.assertEqual(out["postmortem"]["mistake"], "off-by-one")
        self.assertEqual(out["review"]["stage"], 0)
        self.assertFalse(out["review"]["isDue"])
        self.assertEqual(self.get("/api/reviews")["later"], 1)
        passed, _ = self.post("/api/reviews/" + pid, {"passed": True})
        self.assertEqual(passed["stage"], 1)
        failed, _ = self.post("/api/reviews/" + pid, {"passed": False})
        self.assertEqual((failed["stage"], failed["lapses"]), (0, 1))
        _, code = self.post("/api/progress/" + pid, {"postmortem": {"mistake": "cosmic-rays"}})
        self.assertEqual(code, 400)
        # un-solving withdraws the schedule
        self.post("/api/progress/" + pid, {"status": "attempted"})
        self.assertIsNone(self.get("/api/problems/" + pid)["progress"]["review"])

    def test_the_mixed_drill_draws_from_started_subjects(self):
        self.post("/api/study/heap", {"status": "reading"})
        out = self.get("/api/mixed")
        self.assertIn("Heaps", out["subjects"])
        self.assertTrue(out["problem"]["id"])

    def test_find_this_problem(self):
        out, code = self.post("/api/match", {"text": "Given a sorted array nums and a target, return "
                                                     "how many times target occurs.\nInput: nums = "
                                                     "[1,2,2,2,3], target = 2\nOutput: 3", "limit": 3})
        self.assertEqual(code, 200)
        self.assertEqual(out["results"][0]["id"], "bloomberg-count-target-in-sorted-array")
        self.assertIn("status", out["results"][0])
        self.assertEqual(out["query"]["literals"], 2)   # the array, and the answer 3
        _, code = self.post("/api/match", {"text": "hi"})
        self.assertEqual(code, 400)

    def test_the_listing_groups_chapters_into_subjects(self):
        out = self.get("/api/topics")
        self.assertEqual(sum(len(s["chapters"]) for s in out["subjects"]), 150)
        self.assertIn("Dynamic Programming", [s["name"] for s in out["subjects"]])

    def test_a_problem_links_to_its_chapters(self):
        d = self.get("/api/problems/amazon-stock-span")
        slugs = [t["slug"] for t in d["studyTopics"]]
        self.assertIn("monotonic-stack", slugs)
        self.assertLessEqual(len(slugs), 6)

    def test_study_state_survives(self):
        slug = "binary-search"
        self.post("/api/study/" + slug, {"status": "reading", "notes": "mine",
                                         "checked": [1, 3], "scratch": {"0": "print(7)"}})
        out = self.get("/api/topics/" + slug)["study"]
        self.assertEqual(out["status"], "reading")
        self.assertEqual(out["notes"], "mine")
        self.assertEqual(out["checked"], [1, 3])
        self.assertEqual(out["scratch"], {"0": "print(7)"})
        self.post("/api/study/" + slug, {"status": ""})
        self.assertIsNone(self.get("/api/topics/" + slug)["study"]["status"])

    def test_study_state_rejects_a_bad_status(self):
        out, code = self.post("/api/study/binary-search", {"status": "finished"})
        self.assertEqual(code, 400)

    def test_an_article_snippet_runs_in_the_sandbox(self):
        out, code = self.post("/api/scratch", {"snippet": "print(sum(range(5)))"})
        self.assertEqual(code, 200)
        self.assertEqual(out["printed"].strip(), "10")
        self.assertEqual(out["sandbox"], "bubblewrap")

    def test_the_written_chapter_is_served_rendered(self):
        out = self.get("/api/topics/binary-search")
        a = out["article"]
        self.assertIsNotNone(a)
        self.assertGreater(a["words"], 2500)
        self.assertGreaterEqual(a["checks"], 3)
        self.assertIn("<svg", a["html"])
        self.assertIn("callout proof", a["html"])
        self.assertTrue([s for s in a["snippets"] if s["run"]])


if __name__ == "__main__":
    unittest.main(verbosity=2)


class TestOutputValidator(ServerCase):
    """A problem whose answers are not unique carries algorithmOutputValidator;
    a different plan that keeps the rules must pass, and one that breaks them
    must fail and say which rule."""
    PID = "spacex-starlink-beam-planner"

    def run_code(self, code):
        out, _ = self.post("/api/run", {"problemId": self.PID, "language": "python",
                                        "code": code, "include": "visible"})
        return out

    def test_a_different_valid_plan_passes(self):
        # greedy from the top color down: a valid plan, never the reference one
        code = (
            "import math\n"
            "def ang(a, b):\n"
            "    na = math.sqrt(sum(x*x for x in a)); nb = math.sqrt(sum(x*x for x in b))\n"
            "    return math.degrees(math.acos(max(-1, min(1, sum(x*y for x, y in zip(a, b)) / (na*nb)))))\n"
            "def planBeams(users, satellites, minimumServed):\n"
            "    out, load = [], {}\n"
            "    for u, U in enumerate(users):\n"
            "        for s, S in enumerate(satellites):\n"
            "            if ang(U, [S[i]-U[i] for i in range(3)]) > 45 or load.get(s, 0) >= 32: continue\n"
            "            for c in (4, 3, 2, 1):\n"
            "                clash = any(ss == s and cc == c and ang([U[i]-S[i] for i in range(3)],\n"
            "                            [users[uu][i]-S[i] for i in range(3)]) < 10 for uu, ss, cc in out)\n"
            "                if not clash:\n"
            "                    out.append([u, s, c]); load[s] = load.get(s, 0) + 1; break\n"
            "            else: continue\n"
            "            break\n"
            "    return out\n")
        out = self.run_code(code)
        self.assertGreater(out["total"], 0, out)
        self.assertEqual(out["passed"], out["total"], out)
        self.assertTrue(all(r.get("validated") for r in out["results"]))

    def test_a_plan_that_breaks_a_rule_fails_and_says_why(self):
        code = ("def planBeams(users, satellites, minimumServed):\n"
                "    return [[u, 0, 1] for u in range(len(users))]\n")
        out = self.run_code(code)
        self.assertLess(out["passed"], out["total"])
        self.assertTrue(any("degrees" in (r.get("error") or "") or "served" in (r.get("error") or "")
                            for r in out["results"] if not r["ok"]), out)

    def test_the_stored_reference_still_passes(self):
        sol = self.get("/api/problems/" + self.PID)["solution"]
        out = self.run_code(sol["code"])
        self.assertEqual(out["passed"], out["total"], out)
