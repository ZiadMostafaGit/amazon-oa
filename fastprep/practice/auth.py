"""A password in front of the whole app, when FP_PASSWORD is set.

The site runs code that strangers could send it, so on a public host it must
not be open to everyone. One password, one long-lived cookie: you sign in once
per browser and stay signed in for a year. Changing FP_PASSWORD signs every
browser out, because the cookie is an HMAC of the password.

Without FP_PASSWORD (running on your own machine) nothing changes.
"""

from __future__ import annotations

import hashlib
import hmac
import html
import os
import threading
import time
from urllib.parse import parse_qs, quote

COOKIE = "fp_auth"
MAX_AGE = 365 * 24 * 3600
OPEN_PATHS = {"/login", "/api/health", "/favicon.ico"}

_fails: dict[str, list] = {}
_lock = threading.Lock()


def password() -> str:
    return os.environ.get("FP_PASSWORD", "")


def enabled() -> bool:
    return bool(password())


def _token() -> str:
    return hmac.new(password().encode(), b"fastprep-auth-v1", hashlib.sha256).hexdigest()


def signed_in(headers) -> bool:
    if not enabled():
        return True
    raw = headers.get("Cookie") or ""
    for part in raw.split(";"):
        k, _, v = part.strip().partition("=")
        if k == COOKIE and hmac.compare_digest(v, _token()):
            return True
    return False


def allowed(path: str) -> bool:
    return path in OPEN_PATHS or path.startswith("/vendor/fonts/")


def caller(handler) -> str:
    """Who is asking, for the limit on wrong passwords. nginx on the VPS sets
    X-Real-IP; Azure does not and would pass on one a visitor made up, but it
    adds the real address at the end of X-Forwarded-For."""
    if os.environ.get("FP_PROXY") == "azure":
        last = (handler.headers.get("X-Forwarded-For") or "").split(",")[-1].strip()
        return last or handler.client_address[0]
    return handler.headers.get("X-Real-IP") or handler.client_address[0]


def _too_many(ip: str) -> bool:
    now = time.time()
    with _lock:
        recent = [t for t in _fails.get(ip, []) if now - t < 600]
        _fails[ip] = recent
        return len(recent) >= 10


def _failed(ip: str) -> None:
    with _lock:
        _fails.setdefault(ip, []).append(time.time())


def page(prefix: str, nxt: str, error: str = "") -> bytes:
    msg = '<p class="err">%s</p>' % html.escape(error) if error else ""
    return ("""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>FastPrep practice</title>
<link rel="stylesheet" href="%(p)s/vendor/fonts/text.css">
<style>
/* the colours are those of static/skin.css, which is behind this page */
:root{color-scheme:light;--ground:#e2a5b5;--board:#fff;--edge:#f3dce4;--cast:#cb8a9e;--ink:#2a1030;--dim:#552a59;--line:#957890;--on:#fff;--key:#12041a;--bad:#c4122f;--lit:#fff}
@media (prefers-color-scheme:dark){:root{color-scheme:dark;--ground:#23122b;--board:#2f1b39;--edge:#452b52;--cast:#150a1b;--ink:#f1e4ee;--dim:#c9b1c9;--line:#97779f;--on:#2a1030;--key:#c795a4;--bad:#ff8d93;--lit:#f3c08c}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;display:grid;grid-template-columns:minmax(0,380px) minmax(0,300px);justify-content:center;align-items:center;gap:clamp(24px,8vw,120px);
padding:32px;background:var(--ground);color:var(--ink);font:16px/1.5 "Hanken Grotesk",system-ui,sans-serif}
h1{margin:0 0 26px -4px;font-size:clamp(56px,8vw,88px);line-height:.9;letter-spacing:-.065em;font-weight:740}
form{padding:22px 24px 26px;background:var(--board);border-radius:6px;box-shadow:0 4px 0 var(--edge),0 5px 0 var(--cast),12px 17px 0 -3px var(--cast)}
label{display:block;margin:0 0 8px;font-weight:640;letter-spacing:-.018em}
input{width:100%%;height:48px;margin:0 0 14px;padding:0 13px;font:inherit;font-size:17px;color:inherit;background:var(--board);border:1px solid var(--line);border-radius:6px}
:focus-visible{outline:3px solid var(--ink);outline-offset:2px}input:focus-visible{outline-offset:-1px}
button{height:48px;padding:0 24px;font:inherit;font-size:16.5px;font-weight:660;letter-spacing:-.015em;color:var(--on);background:var(--ink);border:0;border-radius:6px;box-shadow:0 3px 0 var(--key);cursor:pointer}
button:active{transform:translateY(3px);box-shadow:none}
.err{margin:0 0 12px;font-weight:600;color:var(--bad)}
svg{display:block;width:100%%;height:auto;stroke:var(--ink);stroke-width:1.3;stroke-linejoin:round;fill:var(--board)}
.side{fill:var(--edge)}.lit{fill:var(--lit)}.shade{fill:var(--cast);stroke:none}.line{fill:none}
@media (max-width:720px){body{grid-template-columns:minmax(0,420px);align-content:center;gap:30px;padding:24px 28px 40px 22px}svg{order:-1;width:150px}h1{margin-bottom:20px}}
</style></head><body>
<main><h1>FastPrep</h1>
<form method="post" action="%(p)s/login">
<label for="pw">Password</label>%(msg)s
<input id="pw" type="password" name="password" autofocus autocomplete="current-password">
<input type="hidden" name="next" value="%(next)s">
<button type="submit">Sign in</button>
</form></main>
<svg viewBox="0 0 300 400" aria-hidden="true">
<path class="shade" d="M110 340l120-60 66 33-120 60z"/>
<path d="M60 60l70-35 70 35-70 35z"/><path d="M60 60v250l70 35V95z"/><path class="side" d="M200 60v250l-70 35V95z"/>
<path class="lit" d="M60 185l70 35v25l-70-35zM60 260l70 35v25l-70-35z"/><path class="lit" d="M200 110v25l-70 35v-25z"/>
<path class="line" d="M60 85l70 35 70-35M60 110l70 35 70-35M60 135l70 35 70-35M60 160l70 35 70-35M60 185l70 35 70-35M60 210l70 35 70-35M60 235l70 35 70-35M60 260l70 35 70-35M60 285l70 35 70-35"/>
<path d="M4 262l52-26 52 26-52 26z"/><path d="M4 262v74l52 26v-74z"/><path class="side" d="M108 262v74l-52 26v-74z"/>
<path class="lit" d="M108 287l-52 26v24l52-26z"/><path class="line" d="M4 287l52 26 52-26M4 311l52 26 52-26"/>
</svg></body></html>""" % {"p": html.escape(prefix), "msg": msg, "next": html.escape(nxt)}).encode()


def handle_login(handler, prefix: str) -> None:
    """POST /login: check the password, set the cookie, go back where you were."""
    ip = caller(handler)
    n = int(handler.headers.get("Content-Length") or 0)
    form = parse_qs(handler.rfile.read(min(n, 10_000)).decode("utf-8", "replace"))
    given = (form.get("password") or [""])[0]
    nxt = (form.get("next") or [""])[0]
    if not nxt.startswith("/") or nxt.startswith("//"):
        nxt = prefix + "/"
    if _too_many(ip):
        time.sleep(1)
        return handler._send(429, page(prefix, nxt, "Too many attempts. Wait ten minutes."),
                             "text/html; charset=utf-8")
    if not enabled() or not hmac.compare_digest(given.encode(), password().encode()):
        _failed(ip)
        time.sleep(1)
        return handler._send(401, page(prefix, nxt, "That password is not right."),
                             "text/html; charset=utf-8")
    https = handler.headers.get("X-Forwarded-Proto") == "https"
    # over https, SameSite=None so the login also holds when a host shows the
    # app inside a frame (Hugging Face Spaces does); Lax otherwise
    cookie = "%s=%s; Max-Age=%d; Path=%s; HttpOnly; %s" % (
        COOKIE, _token(), MAX_AGE, prefix or "/",
        "SameSite=None; Secure" if https else "SameSite=Lax")
    handler.send_response(303)
    handler.send_header("Set-Cookie", cookie)
    handler.send_header("Location", nxt)
    handler.send_header("Content-Length", "0")
    handler.end_headers()


def deny(handler, path: str, prefix: str, original: str) -> None:
    if path.startswith("/api/"):
        return handler._json({"error": "sign in first", "login": prefix + "/login"}, 401)
    handler.send_response(302)
    handler.send_header("Location", "%s/login?next=%s" % (prefix, quote(original, safe="/?=&")))
    handler.send_header("Content-Length", "0")
    handler.end_headers()
