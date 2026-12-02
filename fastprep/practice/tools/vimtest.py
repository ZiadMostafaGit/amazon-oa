"""Drive the real editor (CodeMirror + vim + editkit.js + editor.js) in headless Chromium.

Run where playwright is installed, e.g. on the server, from fastprep/practice:
  docker run --rm -v $PWD:/w -e STATIC=/w/static -w /w mcr.microsoft.com/playwright/python:v1.58.0-noble \
    sh -c "pip install -q playwright==1.58.0 && python tools/vimtest.py"
"""
import os, sys, json
from playwright.sync_api import sync_playwright

STATIC = os.environ.get("STATIC", "/home/ziad/amazon-oa/fastprep/practice/static")
SCRIPTS = """vendor/codemirror/codemirror.min.js vendor/codemirror/mode/python/python.min.js vendor/codemirror/mode/clike/clike.min.js vendor/codemirror/addon/mode/simple.min.js vendor/codemirror/mode/rust/rust.min.js vendor/codemirror/mode/go/go.min.js vendor/codemirror/addon/edit/closebrackets.min.js vendor/codemirror/addon/edit/matchbrackets.min.js vendor/codemirror/addon/comment/comment.min.js vendor/codemirror/addon/selection/active-line.min.js vendor/codemirror/addon/hint/show-hint.min.js vendor/codemirror/addon/dialog/dialog.min.js vendor/codemirror/addon/lint/lint.min.js vendor/codemirror/addon/search/searchcursor.min.js vendor/codemirror/keymap/vim.min.js vendor/codemirror/addon/search/search.min.js vendor/codemirror/addon/search/jump-to-line.min.js pyenv.js editkit.js editor.js""".split()
CSS = "vendor/codemirror/codemirror.min.css vendor/codemirror/theme/material-darker.min.css vendor/codemirror/addon/dialog/dialog.min.css vendor/codemirror/addon/lint/lint.min.css styles.css".split()
PAGE = ("<!doctype html><html><head>" + "".join('<link rel="stylesheet" href="/%s">' % c for c in CSS) +
        "</head><body><p id=para>copied from the statement</p><div style='height:500px;position:relative'>"
        "<textarea id=ta></textarea></div><div id=mode></div>" +
        "".join('<script src="/%s"></script>' % s for s in SCRIPTS) +
        "<script>window.mk=(lang,vim)=>{document.querySelectorAll('.CodeMirror').forEach(e=>e.remove());"
        "const ta=document.getElementById('ta');ta.value='';window.E=PyEditor.create(ta,{lang:lang,vim:vim,"
        "onModeChange:m=>document.getElementById('mode').textContent=m});window.cm=E.cm;cm.focus();}</script>"
        "</body></html>")

fails = []
def check(name, got, want):
    ok = got == want
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else "\n     got  %r\n     want %r" % (got, want)))
    if not ok: fails.append(name)

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context()
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin="http://localhost:8765")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and errs.append(m.text))
    def route(r):
        path = r.request.url.split("8765", 1)[1].split("?")[0]
        if path == "/t.html":
            return r.fulfill(body=PAGE, content_type="text/html")
        f = os.path.join(STATIC, path.lstrip("/"))
        if os.path.isfile(f):
            ct = "text/css" if f.endswith(".css") else "application/javascript" if f.endswith(".js") else "application/octet-stream"
            return r.fulfill(body=open(f, "rb").read(), content_type=ct)
        r.fulfill(status=404, body="")
    pg.route("http://localhost:8765/**", route)
    pg.goto("http://localhost:8765/t.html")

    def setup(text, lang="python", cur=(0, 0), vim=True):
        pg.evaluate("([l,v])=>mk(l,v)", [lang, vim])
        pg.evaluate("([t,l,c])=>{cm.setValue(t);cm.setCursor(l,c);cm.focus();}", [text, cur[0], cur[1]])
    def keys(s):
        for k in s:
            pg.keyboard.press(k)
    def val(): return pg.evaluate("cm.getValue()")
    def cur(): return pg.evaluate("[cm.getCursor('from').line, cm.getCursor('from').ch]")
    def clipboard(): return pg.evaluate("navigator.clipboard.readText()")
    def setclip(t): pg.evaluate("t=>navigator.clipboard.writeText(t)", t)

    # ---------- gc ----------
    setup("a = 1\nb = 2\nc = 3\n", cur=(0, 0))
    keys("gcc"); check("gcc comments a line (python)", val(), "# a = 1\nb = 2\nc = 3\n")
    keys("gcc"); check("gcc again uncomments", val(), "a = 1\nb = 2\nc = 3\n")
    keys("gcj"); check("gcj comments two lines", val(), "# a = 1\n# b = 2\nc = 3\n")
    keys("u"); check("u undoes gc in one step", val(), "a = 1\nb = 2\nc = 3\n")
    setup("def f():\n    x = 1\n    y = 2\n    return x\n", cur=(1, 4))
    keys(["Shift+V", "j", "g", "c"]); check("visual line gc keeps the indent", val(), "def f():\n    # x = 1\n    # y = 2\n    return x\n")
    keys("."); check("dot repeats gc", val(), "def f():\n    x = 1\n    y = 2\n    return x\n")
    keys(["3", "g", "c", "c"]); check("3gcc", val(), "def f():\n    # x = 1\n    # y = 2\n    # return x\n")
    setup("int a;\nint b;\n", lang="cpp")
    keys("gcip"); check("gcip in C++ uses //", val(), "// int a;\n// int b;\n")
    setup("x := 1\n", lang="go"); keys("gcc"); check("go //", val(), "// x := 1\n")
    setup("let x = 1;\n", lang="rust"); keys("gcc"); check("rust //", val(), "// let x = 1;\n")
    setup("# a\nb\n"); keys("gcj"); check("mixed lines get commented (not toggled per line)", val(), "# # a\n# b\n")
    # dd still works, d$ etc
    setup("one two\nthree\n"); keys("dd"); check("dd still deletes a line", val(), "three\n")
    setup("one two\n"); keys("dw"); check("dw still works", val(), "two\n")

    # ---------- surround ----------
    setup("print(hello)\n", cur=(0, 8))
    keys(["d", "s", "("]); check("ds( removes parens", val(), "printhello\n")
    setup("x = ( a + b )\n", cur=(0, 7))
    keys(["d", "s", "("]); check("ds( drops the inner padding", val(), "x = a + b\n")
    setup("s = 'hi there'\n", cur=(0, 7))
    keys(["c", "s", "'", '"']); check("cs'\" swaps quotes", val(), 's = "hi there"\n')
    setup("f[a]\n", cur=(0, 2))
    keys(["c", "s", "[", ")"]); check("cs[) swaps brackets", val(), "f(a)\n")
    setup("hello world\n", cur=(0, 1))
    keys(["y", "s", "i", "w", '"']); check("ysiw\" wraps a word", val(), '"hello" world\n')
    setup("hello world\n", cur=(0, 1))
    keys(["y", "s", "i", "w", "("]); check("ysiw( pads", val(), "( hello ) world\n")
    setup("    return x\n", cur=(0, 6))
    keys(["y", "s", "s", ")"]); check("yss) wraps the line text", val(), "    (return x)\n")
    setup("a b c\n", cur=(0, 2))
    keys(["v", "l", "l", "S", "]"]); check("visual S] wraps the selection", val(), "a [b c]\n")
    setup("hello\n", cur=(0, 1))
    keys(["y", "s", "i", "w", "Escape"]); check("Esc cancels a pending surround", val(), "hello\n")
    keys("x"); check("...and vim keeps working after", val(), "ello\n")
    setup("foo(bar(baz))\n", cur=(0, 9))
    keys(["d", "s", ")"]); check("ds) picks the innermost pair", val(), "foo(barbaz)\n")
    setup("abc\nabc\n"); keys(["y", "y", "j", "p"]); check("yy p still works", val(), "abc\nabc\nabc\n")

    # ---------- Y and ]d ----------
    setup("hello world\n", cur=(0, 6)); keys(["Shift+Y"])
    check("Y yanks to end of line", pg.evaluate("CodeMirror.Vim.getRegisterController().unnamedRegister.toString()"), "world")

    # ---------- clipboard ----------
    setup("alpha beta\n", cur=(0, 0)); keys("yiw"); pg.wait_for_timeout(50)
    check("yiw writes the system clipboard", clipboard(), "alpha")
    keys("yy"); pg.wait_for_timeout(50)
    check("yy writes a line (with newline)", clipboard(), "alpha beta\n")
    keys("dd"); pg.wait_for_timeout(50); check("dd goes to the clipboard too", clipboard(), "alpha beta\n")
    keys(['"', "_", "d", "d"]); pg.wait_for_timeout(50); check('"_dd leaves it alone', clipboard(), "alpha beta\n")
    setup("x\n", cur=(0, 0))
    setclip("from outside"); pg.evaluate("window.dispatchEvent(new Event('focus'))"); pg.wait_for_timeout(100)
    keys("p"); check("p pastes what was copied elsewhere", val(), "xfrom outside\n")
    setclip("line one\n"); pg.evaluate("cm.getInputField().blur()"); pg.wait_for_timeout(30); pg.evaluate("cm.focus()"); pg.wait_for_timeout(100)
    keys("p"); check("clipboard text ending in newline pastes linewise", val(), "xfrom outside\nline one\n")
    # copy from the page (statement) then p
    setup("x\n", cur=(0, 0))
    pg.evaluate("cm.getInputField().blur()")
    pg.evaluate("""()=>{const r=document.createRange();r.selectNodeContents(document.getElementById('para'));
       const s=getSelection();s.removeAllRanges();s.addRange(r);}""")
    pg.keyboard.press("Control+c"); pg.wait_for_timeout(50)
    pg.evaluate("cm.focus()"); pg.wait_for_timeout(100); keys("P")
    check("text copied from the page pastes with P", val(), "copied from the statementx\n")
    setup("abc def\n", cur=(0, 0)); keys(["v", "e"]); pg.keyboard.press("Control+c"); pg.wait_for_timeout(50)
    check("Ctrl+C in visual copies", clipboard(), "abc")
    check("...and leaves visual mode", pg.evaluate("!!cm.state.vim.visualMode"), False)
    setup("q\n", cur=(0, 0)); keys(['"', "+", "y", "y"]); pg.wait_for_timeout(50)
    check('"+yy writes the clipboard', clipboard(), "q\n")
    setclip("ZZ"); pg.evaluate("window.dispatchEvent(new Event('focus'))"); pg.wait_for_timeout(100)
    keys(['"', "+", "p"]); check('"+p pastes the clipboard', val(), "qZZ\n")
    setup("ab\n", cur=(0, 0)); keys("yl"); pg.wait_for_timeout(30)
    keys(["$", "3", "p"]); check("3p repeats", val(), "abaaa\n")
    setup("one\n", cur=(0, 0)); setclip("PASTED"); pg.evaluate("window.dispatchEvent(new Event('focus'))"); pg.wait_for_timeout(100)
    keys(["v", "i", "w", "p"]); check("visual p replaces with clipboard", val(), "PASTED\n")
    # paste event in normal mode (Ctrl+Shift+V)
    setup("z\n", cur=(0, 0)); setclip("ins")
    pg.keyboard.press("Control+Shift+v"); pg.wait_for_timeout(100)
    check("Ctrl+Shift+V pastes vim-style in normal mode", val(), "zins\n")
    check("...and stays in normal mode", pg.evaluate("!!cm.state.vim.insertMode"), False)
    setup("", cur=(0, 0)); keys("i"); setclip("typed"); pg.keyboard.press("Control+v"); pg.wait_for_timeout(100)
    check("Ctrl+V in insert mode pastes", val(), "typed")

    # ---------- find & replace ----------
    setup("foo bar foo\nFoo baz foo\n", vim=False, cur=(0, 0))
    pg.keyboard.press("Control+f"); pg.wait_for_timeout(50)
    check("Ctrl+F opens the panel seeded with the word", pg.evaluate("document.querySelector('.fp-find-q').value"), "foo")
    check("count is case-insensitive by default", pg.evaluate("document.querySelector('.fp-find-count').textContent"), "1 of 4")
    pg.keyboard.press("Alt+c"); pg.wait_for_timeout(30)
    check("Alt+C matches case", pg.evaluate("document.querySelector('.fp-find-count').textContent"), "1 of 3")
    pg.keyboard.press("Enter"); check("Enter goes to the next match", pg.evaluate("document.querySelector('.fp-find-count').textContent"), "2 of 3")
    pg.keyboard.press("Shift+Enter"); check("Shift+Enter goes back", pg.evaluate("document.querySelector('.fp-find-count').textContent"), "1 of 3")
    pg.keyboard.press("Control+h"); pg.keyboard.type("qux")
    pg.keyboard.press("Enter"); check("Replace one", val(), "qux bar foo\nFoo baz foo\n")
    pg.keyboard.press("Control+Alt+Enter"); check("Replace all (case-sensitive)", val(), "qux bar qux\nFoo baz qux\n")
    pg.keyboard.press("Control+z") if False else None
    pg.keyboard.press("Escape"); pg.evaluate("cm.undo()")
    check("replace all is one undo step", val(), "qux bar foo\nFoo baz foo\n")
    check("Esc closes the panel", pg.evaluate("document.querySelector('.fp-find').classList.contains('open')"), False)
    # regex with groups
    setup("f(1, 2)\nf(3, 4)\n", vim=False)
    pg.keyboard.press("Control+h"); pg.wait_for_timeout(30)
    pg.evaluate("document.querySelector('.fp-find-q').focus()")
    pg.keyboard.press("Alt+r"); pg.keyboard.press("Alt+c")   # regex on, case back off
    pg.keyboard.press("Control+a"); pg.keyboard.type(r"f\((\d), (\d)\)")
    check("regex count", pg.evaluate("document.querySelector('.fp-find-count').textContent"), "1 of 2")
    pg.evaluate("document.querySelector('.fp-find-r').focus()"); pg.keyboard.press("Control+a"); pg.keyboard.type("g($2, $1)")
    pg.keyboard.press("Control+Alt+Enter"); check("regex groups $1 $2", val(), "g(2, 1)\ng(4, 3)\n")
    pg.evaluate("document.querySelector('.fp-find-q').focus()"); pg.keyboard.press("Control+a"); pg.keyboard.type("(")
    check("a bad regex says so", pg.evaluate("document.querySelector('.fp-find-count').textContent"), "bad pattern")
    pg.keyboard.press("Alt+r"); pg.keyboard.press("Escape")
    # in selection, vim mode
    setup("a=1\na=2\na=3\na=4\n", cur=(1, 0))
    keys(["Shift+V", "j"]); pg.keyboard.press("Control+h"); pg.wait_for_timeout(30)
    pg.evaluate("document.querySelector('.fp-find-q').focus()"); pg.keyboard.press("Control+a"); pg.keyboard.type("a")
    check("multi-line selection scopes the search", pg.evaluate("document.querySelector('.fp-find-count').textContent"), "1 of 2")
    pg.evaluate("document.querySelector('.fp-find-r').focus()"); pg.keyboard.press("Control+a"); pg.keyboard.type("b")
    pg.keyboard.press("Control+Alt+Enter"); check("replace all inside the selection only", val(), "a=1\nb=2\nb=3\na=4\n")
    pg.keyboard.press("Escape")
    check("vim is back in normal mode after closing", pg.evaluate("[!!cm.state.vim.visualMode, !!cm.state.vim.insertMode, document.activeElement===cm.getInputField()]"), [False, False, True])
    keys("x"); check("and keys go to vim again", len(val().splitlines()[1]), 2)
    # whole word
    setup("ab abc ab\n", vim=False); pg.keyboard.press("Control+f"); pg.keyboard.press("Control+a"); pg.keyboard.type("ab")
    pg.keyboard.press("Alt+w"); check("whole word", pg.evaluate("document.querySelector('.fp-find-count').textContent"), "1 of 2")
    pg.keyboard.press("Alt+w"); pg.keyboard.press("Escape")
    # ctrl+g after closing
    setup("x y x y x\n", vim=False); pg.keyboard.press("Control+f"); pg.keyboard.press("Control+a"); pg.keyboard.type("x"); pg.keyboard.press("Escape")
    pg.keyboard.press("Control+g"); check("Ctrl+G walks the last search", cur(), [0, 4])
    # vim :s still works
    setup("aaa\n"); keys([":"]); pg.keyboard.type("s/a/b/g"); pg.keyboard.press("Enter")
    check("vim :s/a/b/g still works", val(), "bbb\n")
    setup("cat cat\n"); keys(["/"]); pg.keyboard.type("cat"); pg.keyboard.press("Enter"); keys("x")
    check("vim / search still works", val(), "cat at\n")

    # ---------- motions against real Neovim (tools/vim_nvim_expected.json) ----------
    X = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "vim_nvim_expected.json")))
    C, N, KNOWN = X["cases"], X["nvim"], set(X["known"])
    mism = []
    for lang, text in C["texts"].items():
        for (l, c) in C["starts"][lang]:
            for seq in C["seqs"]:
                key = "%s|%d,%d|%s" % (lang, l, c, seq)
                if key in KNOWN: continue
                setup(text, lang="cpp" if lang == "cpp" else "python", cur=(l, c))
                keys([{"V": "Shift+V"}.get(ch, ch) for ch in seq]); pg.wait_for_timeout(10)
                b_ = pg.evaluate("""()=>{const v=cm.state.vim; const m=v.visualMode?(v.visualLine?'V':'v'):(v.insertMode?'i':'n');
                   const a=v.visualMode?v.sel.anchor:cm.getCursor(), h=v.visualMode?v.sel.head:cm.getCursor();
                   return {m:m, v:[a.line,a.ch], c:[h.line,h.ch], t:cm.getValue()}}""")
                a_ = N[key]
                cur_ = b_["c"] if not (a_["m"][0] == "n" and b_["m"] == "i") else [b_["c"][0], max(0, b_["c"][1] - 1)]
                same = (a_["t"].rstrip("\n") == b_["t"].rstrip("\n") and a_["c"] == cur_ and
                        (a_["m"][0] == b_["m"][0] or b_["m"] == "i") and (a_["m"][0] not in "vV" or a_["v"] == b_["v"]))
                if not same: mism.append("%s nvim=%s cm=%s" % (key, a_["c"], b_["c"]))
                pg.keyboard.press("Escape"); pg.keyboard.press("Escape")
    check("%d motion cases match Neovim" % (len(C["texts"]) and sum(len(C["starts"][k]) for k in C["texts"]) * len(C["seqs"]) - len(KNOWN)), mism, [])

    print("\npage errors:", errs if errs else "none")
    b.close()
print("\n%d failed" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
