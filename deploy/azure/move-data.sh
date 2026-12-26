#!/usr/bin/env bash
# Copy progress and screenshots from the VPS straight to the Azure folder.
# Run on your laptop: only the upload link passes through it.
#
#   bash deploy/azure/move-data.sh user@server      (then paste the link)
#
# Nothing on the VPS is changed. It refuses to replace progress that Azure
# already holds; add --replace to mean it.
set -euo pipefail
HOST=${1:?usage: move-data.sh user@server [--replace]}; MODE=${2:-}
read -rsp "Upload link from 'setup.sh link': " URL; echo
{ printf '%s\n%s\n' "$URL" "$MODE"; } | ssh "$HOST" 'python3 -c "$(cat <<'"'"'PY'"'"'
import subprocess, sys, tempfile, os, urllib.request, urllib.error, concurrent.futures as cf
url, mode = sys.stdin.readline().strip(), sys.stdin.readline().strip()
base, sas = url.split("?", 1)
C = "collection-subsystem"
def call(method, path, query="", headers={}, data=None):
    r = urllib.request.Request(base + path + "?" + (query + "&" if query else "") + sas, data=data, method=method,
                               headers=dict({"x-ms-version": "2022-11-02"}, **headers))
    for n in range(4):
        try:
            return urllib.request.urlopen(r, timeout=120)
        except urllib.error.HTTPError as e:
            if e.code < 500 or n == 3: raise
def size(path):
    try: return int(call("HEAD", path).headers["Content-Length"])
    except urllib.error.HTTPError as e:
        if e.code == 404: return None
        raise
def put(path, blob):
    call("PUT", path, "", {"x-ms-type": "file", "x-ms-content-length": str(len(blob)), "Content-Length": "0"}, b"")
    for i in range(0, len(blob), 4 << 20):
        part = blob[i:i + (4 << 20)]
        call("PUT", path, "comp=range", {"x-ms-write": "update", "x-ms-range": "bytes=%d-%d" % (i, i + len(part) - 1)}, part)
if size("/progress.db") is not None and mode != "--replace":
    sys.exit("Azure already holds progress. Nothing was copied. Add --replace to overwrite it.")
tmp = tempfile.mkdtemp()
snap = "import sqlite3;a=sqlite3.connect(\"/data/progress.db\");b=sqlite3.connect(\"/tmp/fp-move.db\");a.backup(b);b.execute(\"PRAGMA journal_mode=DELETE\");b.close()"
subprocess.run(["docker", "exec", C, "python3", "-c", snap], check=True)
with open(tmp + "/progress.db", "wb") as f:      # /tmp there is in memory: docker cp cannot see it
    subprocess.run(["docker", "exec", C, "cat", "/tmp/fp-move.db"], check=True, stdout=f)
subprocess.run(["docker", "exec", C, "rm", "-f", "/tmp/fp-move.db"], check=True)
subprocess.run(["docker", "cp", C + ":/data/images", tmp + "/images"], check=True, stdout=subprocess.DEVNULL)
try: call("PUT", "/images", "restype=directory", {"Content-Length": "0"}, b"")
except urllib.error.HTTPError as e:
    if e.code != 409: raise
def one(n):
    blob = open(tmp + "/images/" + n, "rb").read()
    if not blob or size("/images/" + n) == len(blob): return 0
    put("/images/" + n, blob); return 1
names = [n for n in sorted(os.listdir(tmp + "/images")) if not n.endswith(".part")]
sent = 0
with cf.ThreadPoolExecutor(12) as ex:
    for k, did in enumerate(ex.map(one, names), 1):
        sent += did
        if k % 250 == 0 or k == len(names): print("screenshots %d/%d" % (k, len(names)), flush=True)
blob = open(tmp + "/progress.db", "rb").read()
put("/progress.db", blob)
print("progress copied (%d KB), %d screenshots sent" % (len(blob) // 1024, sent))
subprocess.run(["rm", "-rf", tmp])
PY
)"'
