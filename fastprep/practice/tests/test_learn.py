"""The Learn path: the order holds together, every card is whole, and what you mark is kept."""
import os, sys, tempfile, unittest

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [HERE, os.path.join(HERE, "tools")]

import cards
import learn
import progress as progress_mod
import topics as topics_mod


class TestLearn(unittest.TestCase):
    def test_no_topic_comes_before_what_it_needs(self):
        seen = []
        for lv in learn.order()["levels"]:
            for t in lv["topics"]:
                self.assertNotIn(t["slug"], seen, "listed twice")
                for need in t["needs"]:
                    self.assertIn(need, seen, "%s needs %s first" % (t["slug"], need))
                seen.append(t["slug"])

    def test_every_topic_has_a_whole_card(self):
        """Shape only; tools/cards.py also compiles the code and runs its proof."""
        for slug in sorted(learn.slugs()):
            with self.subTest(slug):
                self.assertEqual(cards.check(slug, build=False), [])

    def test_the_page_never_gets_the_proof(self):
        for lv in learn.listing(topics_mod)["levels"]:
            for t in lv["topics"]:
                self.assertNotIn("proof", t["card"])

    def test_what_you_mark_is_kept(self):
        with tempfile.TemporaryDirectory() as d:
            p = progress_mod.Progress(os.path.join(d, "p.db"))
            slug = "constructive"                    # on the path, but not a chapter
            self.assertNotIn(slug, topics_mod.index()["bySlug"])
            p.topic_update(slug, extra={"know": 2})
            got = {t["slug"]: t["know"] for lv in learn.listing(topics_mod, p)["levels"] for t in lv["topics"]}
            self.assertEqual(got[slug], 2)
            self.assertEqual(got["heap"], 0)


if __name__ == "__main__":
    unittest.main()
