#!/bin/sh
# Copy everything the live site holds that git does not: your progress
# (progress.db), the live problem bank (fastprep.db, which grows with every
# sync), and the screenshot cache. Run it from your own computer:
#
#     sh deploy/backup.sh                     # -> ~/amazon-oa-backups/<date>/
#     HOST=root@other.host sh deploy/backup.sh
#
# The databases are copied with SQLite's online backup, so the site keeps
# running and the copy is consistent. To restore on any machine: clone the
# repo, copy fastprep.bak.db over fastprep/fastprep.db, `docker compose up
# --build -d`, then `docker cp progress.bak.db fastprep-practice:/data/progress.db`
# and restart the container.
set -eu
HOST=${HOST:-root@server.logic-leap.ai}
C=${CONTAINER:-fastprep-practice}
OUT=${OUT:-$HOME/amazon-oa-backups/$(date +%F)}
mkdir -p "$OUT"

ssh "$HOST" "docker exec -i $C python -" <<'PY'
import sqlite3
for src, dst in (("/data/progress.db", "/data/progress.bak.db"),
                 ("/app/fastprep.db", "/data/fastprep.bak.db")):
    a = sqlite3.connect(src); b = sqlite3.connect(dst)
    a.backup(b); b.close(); a.close()
PY
ssh "$HOST" "docker exec $C sh -c 'cd /data && tar czf - progress.bak.db fastprep.bak.db images; rm -f progress.bak.db fastprep.bak.db'" \
  | tar xzf - -C "$OUT"

python3 - "$OUT" <<'PY'
import sqlite3, sys
d = sys.argv[1]
n = sqlite3.connect(d + "/fastprep.bak.db").execute("select count(*) from problems").fetchone()[0]
m = sqlite3.connect(d + "/progress.bak.db").execute("select count(*) from progress").fetchone()[0]
print("backed up to %s: %d problems in the bank, %d problems with progress" % (d, n, m))
PY
