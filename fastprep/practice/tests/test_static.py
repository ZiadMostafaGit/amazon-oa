"""Rules about the page that a Python test can still hold us to.

These exist because of a real bug: #study and #workspace were given `display`
in the stylesheet, which beats the browser's [hidden] rule, so toggling
`el.hidden` from JavaScript changed nothing visible. Every other pane in the
file had its own `[hidden]{display:none}` rule; the two new ones did not.
"""
import os, re, unittest

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STATIC = os.path.join(HERE, "static")


def read(name):
    with open(os.path.join(STATIC, name), encoding="utf-8") as fh:
        return fh.read()


class TestHiddenActuallyHides(unittest.TestCase):
    def test_a_global_rule_makes_hidden_win(self):
        css = read("styles.css")
        self.assertRegex(
            css, r"\[hidden\]\s*\{\s*display\s*:\s*none\s*!important",
            "without a global [hidden] rule, any element with its own display "
            "cannot be hidden from JavaScript")

    def test_every_toggled_element_has_a_display_rule_it_can_lose_to(self):
        """Whatever JS toggles must be an id the stylesheet does not re-show."""
        js = read("app.js") + read("study.js") + read("timer.js")
        css = read("styles.css")
        toggled = set(re.findall(r"\$\('#([a-zA-Z]+)'\)\.hidden\s*=", js))
        toggled |= set(re.findall(r"#([a-zA-Z]+)'\)\.hidden\s*=", js))
        self.assertTrue(toggled, "no hidden toggles found - did the app change?")
        for el in sorted(toggled):
            own = re.search(r"#%s\s*\{([^}]*)\}" % el, css)
            if own and re.search(r"display\s*:", own.group(1)):
                # it has a display of its own, so the global rule is the only
                # thing that can hide it
                self.assertRegex(css, r"\[hidden\]\s*\{\s*display\s*:\s*none\s*!important",
                                 "#%s sets display and would ignore [hidden]" % el)


class TestNoDanglingSelectors(unittest.TestCase):
    """Every $('#id') must be an id something actually creates.

    This exists because of a real bug: the interface rebuild left a second copy
    of runFuzz() behind that still reached for `#editorHost .results`, an id
    the new page does not have. Nothing complained until it ran.
    """

    SCRIPTS = ("app.js", "study.js", "timer.js", "motion.js", "views.js", "browse.js", "today.js",
               "path.js", "finder.js")

    def known_ids(self):
        ids = set(re.findall(r'id="([\w-]+)"', read("index.html")))
        for name in self.SCRIPTS:                      # ids the scripts create
            js = read(name)
            ids |= set(re.findall(r"\.id = '([\w-]+)'", js))
        return ids

    def test_every_id_selector_resolves(self):
        ids = self.known_ids()
        for name in self.SCRIPTS:
            js = read(name)
            used = set(re.findall(r"\$\('#([\w-]+)'", js))
            used |= set(re.findall(r"getElementById\('([\w-]+)'\)", js))
            for el in sorted(used - ids):
                self.fail("%s reaches for #%s, which nothing creates" % (name, el))

    def test_no_function_is_defined_twice(self):
        """Two definitions means the first one is dead code that still reads."""
        for name in self.SCRIPTS:
            names = re.findall(r"^(?:async )?function ([A-Za-z_]\w*)",
                               read(name), re.M)
            dupes = sorted({n for n in names if names.count(n) > 1})
            self.assertFalse(dupes, "%s defines %s more than once" % (name, dupes))


class TestTheEditorIsNotRebuiltBehindYou(unittest.TestCase):
    """Nothing incidental may rebuild the editor.

    Real bug: adding a test case called renderWorkbench(), which throws the
    CodeMirror instance away and builds a new one from the last copy the SERVER
    had. Saving is debounced, so code pasted a moment earlier had not been sent
    yet - and adding a case silently replaced it with the older version. It did
    all that to grey out one button.
    """

    def test_the_case_handlers_do_not_rebuild_the_workbench(self):
        js = read("app.js")
        body = js[js.index("function renderCases("):js.index("function renderSolution(")]
        self.assertNotIn("renderWorkbench()", body,
                         "a case change must repaint the button, not the editor")

    def test_a_rebuild_keeps_whatever_is_in_the_buffer(self):
        js = read("app.js")
        self.assertIn("state.buffers[state.editorKey]", js,
                      "the buffer is kept per problem+language, so the Java tab "
                      "gets Java and switching back still finds your Python")
        self.assertLess(js.index("state.buffers[state.editorKey] = state.editor.getValue()"),
                        js.index("state.editor = null"),
                        "the buffer must be read BEFORE the old editor is discarded")

    def test_opening_another_problem_starts_from_the_server(self):
        """Buffers are per problem; carrying them across would show you the
        wrong code, and by then the server has been flushed anyway."""
        js = read("app.js")
        body = js[js.index("async function openProblem("):js.index("function paintProblem(")]
        self.assertIn("state.buffers = {}", body)
        self.assertLess(body.index("saver.flush()"), body.index("state.buffers = {}"))


class TestNothingTypedIsLost(unittest.TestCase):
    """Every edit is mirrored in the browser as well as sent to the server.

    The server is the store, but it is a debounce away and can be down,
    restarted, or listening somewhere else entirely - none of which is a good
    reason to lose what someone typed.
    """

    def test_every_edit_is_mirrored_locally_before_it_is_sent(self):
        js = read("app.js")
        body = js[js.index("function scheduleSave("):js.index("function scheduleNotes(")]
        self.assertIn("draftSave(", body)
        self.assertLess(body.index("draftSave("), body.index("saver.queue("),
                        "write the local copy first: it is the one that cannot fail")

    def test_the_editor_prefers_whichever_copy_is_newer(self):
        js = read("app.js")
        self.assertIn("draftIsNewer(draft, saved)", js)
        self.assertIn("draftNotice(", js, "a restored draft has to say so")

    def test_the_queue_is_not_dropped_when_there_is_no_sendbeacon(self):
        """flushSync used to clear `pending` before checking sendBeacon, which
        threw the last edit away on any browser that lacks it."""
        js = read("app.js")
        body = js[js.index("  flushSync()"):js.index("  /* the study space saves")]
        self.assertLess(body.index("if (!navigator.sendBeacon) return"),
                        body.index("this.pending = {}"))

    def test_the_page_flushes_on_every_way_out(self):
        js = read("app.js")
        for ev in ("beforeunload", "pagehide", "visibilitychange"):
            self.assertIn(ev, js)

    def test_the_badge_says_where_it_saved(self):
        """A badge that says "saved" while the file never changes has to be
        able to tell you it is talking to a different server."""
        self.assertIn("progressDb", read("app.js"))
        with open(os.path.join(HERE, "serve.py"), encoding="utf-8") as fh:
            self.assertIn('"progressDb": PROGRESS.path', fh.read())


class TestTimerWiring(unittest.TestCase):
    """The timer is one script talking to ids in the page; a typo in either is
    invisible until you click, so hold them to each other here."""

    def test_the_script_is_loaded_before_the_app(self):
        html = read("index.html")
        self.assertLess(html.index('src="timer.js"'), html.index('src="app.js"'),
                        "app.js calls Timer.wire() during boot")

    def test_every_id_the_timer_reaches_for_exists_in_the_page(self):
        html = read("index.html")
        wanted = set(re.findall(r"\$\('#([A-Za-z][\w-]*)'\)", read("timer.js")))
        self.assertIn("timerBtn", wanted, "did the timer stop using $('#...')?")
        for el in sorted(wanted):
            self.assertIn('id="%s"' % el, html, "timer.js reaches for #%s, "
                          "which the page does not have" % el)

    def test_the_app_wires_and_hooks_the_timer(self):
        js = read("app.js")
        self.assertIn("Timer.wire()", js)
        self.assertIn("Timer.onEscape()", js)
        self.assertIn("Timer.onProblemOpened()", js)

    def test_the_server_serves_the_script_under_a_mount_prefix(self):
        """ROUTES is how /site/timer.js is recognised behind a proxy."""
        with open(os.path.join(HERE, "serve.py"), encoding="utf-8") as fh:
            serve = fh.read()
        routes = re.search(r"ROUTES = \{(.*?)\}", serve, re.S).group(1)
        self.assertIn('"timer.js"', routes)


class TestPageWiring(unittest.TestCase):
    def test_study_script_is_loaded_before_the_app(self):
        html = read("index.html")
        self.assertLess(html.index('src="study.js"'), html.index('src="app.js"'),
                        "app.js calls Study.wire() during boot")

    def test_the_study_button_exists(self):
        self.assertIn('id="studyBtn"', read("index.html"))

    def test_the_study_space_does_not_reuse_the_topic_filter_key(self):
        """?topic= is a bank-tag filter; the study space must not collide."""
        js = read("app.js")
        self.assertIn("extra.study = state.topic", js)
        self.assertNotIn("extra.topic = state.topic", js)



class TestEveryPageIsReachable(unittest.TestCase):
    """A redesign once moved the page buttons into a display:none box, put a
    mock catalogue with invented numbers in front, and left Find rendering
    underneath it. Each page must have a visible button and be known to View."""

    PAGES = {"today": "todayBtn", "path": "pathBtn", "problems": "menuBtn",
             "study": "studyBtn", "find": "findBtn"}

    def test_every_page_has_its_button_in_the_nav(self):
        html = read("index.html")
        nav = html[html.index('<nav id="nav"'):]
        nav = nav[:nav.index("</nav>")]
        for page, btn in self.PAGES.items():
            self.assertIn('id="%s"' % btn, nav, "no nav button for " + page)
        self.assertNotIn("display:none", html.replace(" ", ""),
                         "hide things with [hidden], never by parking them in a hidden box")

    def test_only_view_shows_and_hides_pages(self):
        views = read("views.js")
        for page, btn in self.PAGES.items():
            self.assertRegex(views, r"%s:\s+\{ flag: '\w+',\s+pane: .*btn: '#%s'" % (page, btn))
        for name in ("app.js", "today.js", "path.js", "study.js", "finder.js", "browse.js"):
            self.assertNotRegex(read(name), r"\$\('#(workspace|todayView|pathView|study|finder|drawer)'\)\.hidden",
                                name + " toggles a page itself; use View.open()")

    def test_scripts_and_styles_are_routed_under_a_mount_prefix(self):
        with open(os.path.join(HERE, "serve.py"), encoding="utf-8") as fh:
            routes = re.search(r"ROUTES = \{(.*?)\}", fh.read(), re.S).group(1)
        for f in sorted(os.listdir(STATIC)):
            self.assertIn('"%s"' % f, routes, "%s is a 404 behind a mount prefix" % f)

    def test_every_logo_in_the_manifest_exists(self):
        import json
        by_name = json.loads(read("logos/manifest.json"))["byName"]
        self.assertGreater(len(by_name), 100)
        for name, f in by_name.items():
            self.assertTrue(os.path.isfile(os.path.join(STATIC, "logos", f)), name + " -> " + f)


class TestSyncBar(unittest.TestCase):
    """The page shows the background sync and refreshes when it lands."""

    def test_the_bar_exists_and_the_app_polls_the_sync_endpoint(self):
        self.assertIn('id="syncbar"', read("index.html"))
        js = read("app.js")
        self.assertIn("api('api/sync')", js)
        self.assertIn("api('api/sync', { method: 'POST' })", js)
        self.assertIn("Sync.poll();", js)

    def test_a_finished_sync_refreshes_facets_and_the_list(self):
        js = read("app.js")
        body = js[js.index("async function refreshBank()"):]
        body = body[:body.index("\n}\n")]
        for call in ("api('api/facets')", "renderFilters()", "reload()"):
            self.assertIn(call, body)

    def test_the_sync_request_is_relative_to_the_mount_point(self):
        self.assertNotIn("'/api/sync'", read("app.js"))


if __name__ == "__main__":
    unittest.main()
