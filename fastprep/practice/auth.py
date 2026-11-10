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
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>FastPrep practice</title>
<link rel="stylesheet" href="%(p)s/vendor/fonts/text.css">
<style>
:root{--bg:#fff;--ink:#1f2328;--dim:#57606a;--line:#d8dee4;--accent:#0969da;--bad:#cf222e}
@media (prefers-color-scheme:dark){:root{--bg:#161618;--ink:#dedcd6;--dim:#a29f98;--line:#2e2e34;--accent:#93b4ff;--bad:#ee8181}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--ink);
font:16px/1.5 Inter,system-ui,sans-serif;padding:16px}
form{width:100%%;max-width:340px}
h1{font-size:22px;margin:0 0 4px}p{margin:0 0 20px;color:var(--dim)}
input{width:100%%;font:inherit;padding:10px 12px;border:1px solid var(--line);border-radius:8px;
background:transparent;color:inherit;margin-bottom:12px}
input:focus{outline:2px solid var(--accent);outline-offset:-1px}
button{width:100%%;font:inherit;font-weight:600;padding:10px;border:0;border-radius:8px;
background:var(--accent);color:#fff;cursor:pointer}
.err{color:var(--bad);margin:0 0 12px}
</style></head><body>
<form method="post" action="%(p)s/login">
<h1>FastPrep practice</h1><p>Enter the password to continue.</p>%(msg)s
<input type="password" name="password" autofocus autocomplete="current-password" aria-label="Password">
<input type="hidden" name="next" value="%(next)s">
<button type="submit">Sign in</button>
</form></body></html>""" % {"p": html.escape(prefix), "msg": msg, "next": html.escape(nxt)}).encode()


def handle_login(handler, prefix: str) -> None:
    """POST /login: check the password, set the cookie, go back where you were."""
    ip = handler.headers.get("X-Real-IP") or handler.client_address[0]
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
