"""rust-analyzer behind the Rust editor (rustide.py): the workspace it reads,
snippets, filtering, and - where rust-analyzer is installed - real answers."""
import os, sys, time, unittest

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import rustide  # noqa: E402


class TestPieces(unittest.TestCase):
    def test_your_lines_keep_their_numbers(self):
        src = rustide.ide_source("impl Solution {\n}\n")
        self.assertTrue(src.startswith("impl Solution {\n}\n"))
        self.assertIn("pub struct TreeNode", src)
        self.assertIn("pub struct Solution;", src)
        self.assertIn("fn main() {}", src)
        self.assertNotIn("pub struct Solution;", rustide.ide_source("struct Solution;\nfn main() {}\n"))

    def test_snippets_become_text_and_a_cursor(self):
        self.assertEqual(rustide._plain_snippet("push($0)"), ("push()", 5))
        self.assertEqual(rustide._plain_snippet("insert(${1:k}, ${2:v})$0"), ("insert(k, v)", 7))
        self.assertEqual(rustide._plain_snippet("len()"), ("len()", None))

    def test_prefix_match(self):
        self.assertEqual(rustide._match("pu", "push"), 0)
        self.assertEqual(rustide._match("bh", "BinaryHeap"), 2)
        self.assertEqual(rustide._match("Bin", "binary_search"), 1)
        self.assertIsNone(rustide._match("xy", "push"))

    def test_std_is_a_sysroot_project(self):
        p = rustide.project("/w/main.rs", "/lib", "/usr")
        names = [c["display_name"] for c in p["sysroot_project"]["crates"]]
        self.assertEqual(names[:2], ["core", "alloc"])
        self.assertIn("std", names)
        self.assertEqual(p["crates"][0]["root_module"], "/w/main.rs")

    def test_edits_outside_your_code_are_dropped(self):
        code = "a\nb\n"
        inside = [{"range": {"start": {"line": 0, "character": 0}, "end": {"line": 0, "character": 0}}, "newText": "use x;\n"}]
        outside = [{"range": {"start": {"line": 40, "character": 0}, "end": {"line": 40, "character": 1}}, "newText": ""}]
        self.assertEqual(len(rustide._edits(code, inside)), 1)
        self.assertEqual(rustide._edits(code, outside), [])


@unittest.skipUnless(rustide.RA and rustide._src_dir(rustide._sysroot()), "no rust-analyzer + rust-src here")
class TestAnalyzer(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.an = rustide.Analyzer()
        cls.an.start_async()
        t = time.time()
        while (cls.an.starting or not cls.an.ready) and time.time() - t < 150 and not cls.an.failed:
            time.sleep(0.3)

    @classmethod
    def tearDownClass(cls):
        cls.an._stop()

    def labels(self, code, line, ch):
        r = rustide.completions(self.an, code, line, ch)
        return [i["label"] for i in r["items"] or []], r

    def test_ready(self):
        self.assertTrue(self.an.ready, self.an.failed)

    def test_map_methods_through_entry(self):
        code = ("use std::collections::HashMap;\nfn f() {\n    let mut m: HashMap<i32, Vec<i32>> = HashMap::new();\n"
                "    m.entry(1).or_default().\n}\n")
        labels, _ = self.labels(code, 3, 28)
        self.assertIn("push(…)", labels)

    def test_iterator_chain_and_integer_methods(self):
        code = "fn f(v: Vec<i32>) {\n    let w = v.iter().map(|x| x * 2).collect::<Vec<_>>();\n    let n: i64 = 5;\n    n.chec\n}\n"
        labels, _ = self.labels(code, 3, 10)
        self.assertIn("checked_add(…)", labels)

    def test_auto_import_resolves_to_a_use_line(self):
        code = "fn f() {\n    let h = BinaryH\n}\n"
        _, r = self.labels(code, 1, 19)
        it = next(i for i in r["items"] if i["label"].startswith("BinaryHeap"))
        self.assertTrue(it["resolve"])
        edits = rustide.resolve(self.an, code, it["resolve"])["edits"]
        self.assertIn("use std::collections::BinaryHeap;", "".join(e["text"] for e in edits))

    def test_hover_signature_definition(self):
        code = "fn f() {\n    let mut v: Vec<i32> = Vec::new();\n    v.insert(\n}\n"
        self.assertIn("Vec", rustide.hover(self.an, code, 1, 12)["hover"])
        self.assertIn("insert", rustide.signature(self.an, code, 2, 13)["signature"]["label"])
        self.assertEqual(rustide.definition(self.an, code, 2, 4)["at"], [1, 12])


if __name__ == "__main__":
    unittest.main()
