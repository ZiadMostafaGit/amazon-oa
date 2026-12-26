"""Progress kept in a folder that outlives the machine (keep.py)."""
import os, sqlite3, sys, tempfile, unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import auth  # noqa: E402
import keep  # noqa: E402
import progress  # noqa: E402


class TestKeep(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.old, keep.DIR = keep.DIR, os.path.join(self.tmp, "kept")
        os.makedirs(keep.DIR)

    def tearDown(self):
        keep.DIR = self.old

    def db(self, name):
        return os.path.join(self.tmp, name, "progress.db")

    def machine(self, name):
        path = self.db(name)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        said = keep.restore(path)
        return said, progress.Progress(path), path

    def test_a_new_machine_has_what_the_last_one_saved(self):
        said, p, path = self.machine("a")
        self.assertEqual(said, "nothing saved yet")
        k = keep.Keeper(path)
        self.assertEqual(k.save(), "unchanged")
        p.update("x-problem", status="solved")
        self.assertTrue(k.save().startswith("saved"))
        self.assertEqual(k.save(), "unchanged")
        p.update("y-problem", status="attempted")
        k.save()
        said, q, _ = self.machine("b")
        self.assertEqual(said, "restored from progress.db")
        self.assertEqual(q.get("x-problem")["status"], "solved")
        self.assertEqual(q.get("y-problem")["status"], "attempted")
        self.assertFalse([n for n in os.listdir(keep.DIR) if n.endswith((".part", "-wal", "-shm"))])

    def test_a_damaged_copy_falls_back_to_the_day(self):
        _, p, path = self.machine("a")
        p.update("x-problem", status="solved")
        keep.Keeper(path).save(force=True)
        with open(os.path.join(keep.DIR, "progress.db"), "wb") as f:
            f.write(b"not a database at all" * 500)
        said, q, _ = self.machine("b")
        self.assertRegex(said, r"restored from progress-\d{4}-\d\d-\d\d\.db")
        self.assertEqual(q.get("x-problem")["status"], "solved")

    def test_it_never_starts_empty_by_mistake(self):
        with open(os.path.join(keep.DIR, "progress.db"), "wb") as f:
            f.write(b"junk" * 1000)
        with self.assertRaises(RuntimeError):
            keep.restore(self.db("b"))
        keep.DIR = os.path.join(self.tmp, "not-mounted")
        with self.assertRaises(OSError):
            keep.restore(self.db("c"))

    def test_only_the_newest_days_stay(self):
        _, p, path = self.machine("a")
        for n in range(1, 21):
            open(os.path.join(keep.DIR, "progress-2020-01-%02d.db" % n), "w").close()
        keep.Keeper(path).save(force=True)
        self.assertEqual(len([n for n in os.listdir(keep.DIR) if n.startswith("progress-")]), keep.DAYS)

    def test_the_synced_bank_comes_back_unless_the_image_changed(self):
        def bank(name, rows):
            path = os.path.join(self.tmp, name)
            c = sqlite3.connect(path)
            c.execute("create table t(x)")
            c.executemany("insert into t values(?)", [(i,) for i in range(rows)])
            c.commit()
            c.close()
            return path
        idx = os.path.join(self.tmp, "INDEX.json")
        with open(idx, "w") as f:
            f.write("{}")
        a, _, path = bank("a.db", 3), None, self.machine("a")[2]
        same = open(a, "rb").read()
        self.assertEqual(keep.restore_bank(a, idx), "this image's own")
        k = keep.Keeper(path, a, idx)
        c = sqlite3.connect(a)
        c.execute("insert into t values(99)")
        c.commit()
        self.assertEqual(k.save_bank(), "saved")
        b = os.path.join(self.tmp, "b.db")
        with open(b, "wb") as f:
            f.write(same)
        self.assertEqual(keep.restore_bank(b, idx), "as last synced")
        self.assertEqual(sqlite3.connect(b).execute("select count(*) from t").fetchone()[0], 4)
        self.assertEqual(keep.restore_bank(bank("new.db", 7), idx), "this image's own")


class TestWhoIsAsking(unittest.TestCase):
    def test_the_address_the_proxy_saw(self):
        class H:
            client_address = ("10.0.0.1", 1)
            headers = {"X-Real-IP": "1.1.1.1", "X-Forwarded-For": "2.2.2.2, 3.3.3.3"}
        old = os.environ.pop("FP_PROXY", None)
        try:
            self.assertEqual(auth.caller(H), "1.1.1.1")
            os.environ["FP_PROXY"] = "azure"       # there a visitor can write X-Real-IP
            self.assertEqual(auth.caller(H), "3.3.3.3")
        finally:
            os.environ.pop("FP_PROXY", None)
            if old is not None:
                os.environ["FP_PROXY"] = old


if __name__ == "__main__":
    unittest.main()
