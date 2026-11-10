#!/bin/sh
# Snapshot everything git does not hold and push it to the private repo
# ZiadMostafaGit/amazon-oa-backups. See deploy/RESTORE.md for the way back.
#
#   on the server, nightly (root's crontab):
#     30 3 * * * sh ~/Templates/amazon-oa/deploy/nightly-backup.sh >> ~/fp-backups/log 2>&1
#   it needs a write deploy key for the backup repo behind the ssh host alias
#   github-fp-backup (~/.ssh/config).
#
#   sh nightly-backup.sh --tar     only build the snapshot and write it to stdout
#                                  (deploy/backup-to-github.sh uses this)
set -eu
C=${CONTAINER:-fastprep-practice}
APP=${APP_DIR:-$HOME/Templates/amazon-oa}
REMOTE=${BACKUP_REMOTE:-git@github-fp-backup:ZiadMostafaGit/amazon-oa-backups.git}
ROOT=$HOME/fp-backups
DAY=$(date +%F)
OUT=$ROOT/$DAY
mkdir -p "$OUT/data" "$OUT/server"

# 1. consistent copies of the databases while the site keeps running
docker exec -i "$C" python - <<'PY' >&2
import json, sqlite3
for src, dst in (("/data/progress.db", "/data/progress.bak.db"),
                 ("/app/fastprep.db", "/data/fastprep.bak.db")):
    a = sqlite3.connect(src); b = sqlite3.connect(dst)
    a.backup(b); b.close(); a.close()
c = sqlite3.connect("/data/progress.bak.db")
out = {}
for (t,) in c.execute("select name from sqlite_master where type='table'"):
    cur = c.execute('select * from "%s"' % t)
    cols = [d[0] for d in cur.description]
    out[t] = [dict(zip(cols, r)) for r in cur]
json.dump(out, open("/data/progress.json", "w"), indent=1, default=str)
print("snapshot taken")
PY
docker exec "$C" sh -c 'cd /data && tar cf - progress.bak.db progress.json fastprep.bak.db images; rm -f progress.bak.db progress.json fastprep.bak.db' \
  | tar xf - -C "$OUT/data"

# 2. the server-side settings that are not in git
# (the site password in .env is deliberately NOT copied: secrets stay out of git)
nginx -T 2>/dev/null | awk '/^# configuration file/{f=$4} {print > "/dev/null"} /127.0.0.1:8900/{print f}' | head -1 > "$OUT/server/nginx-vhost-path.txt" || true
cp "$APP/deploy/RESTORE.md" "$OUT/RESTORE.md"
( cd "$APP" && git rev-parse HEAD ) > "$OUT/server/code-commit.txt"
date -u '+%F %H:%M UTC' > "$OUT/server/taken-at.txt"

if [ "${1:-}" = "--tar" ]; then
  tar cf - -C "$OUT" .
  exit 0
fi

# 3. push: one orphan commit (the repo only ever holds the latest snapshot)
W=$ROOT/.push
rm -rf "$W" && mkdir -p "$W" && cp -r "$OUT/." "$W/" && cd "$W"
git init -q -b main
git add -A
git -c user.name="fastprep backup" -c user.email="backup@localhost" commit -qm "snapshot $DAY"
git push -q -f "$REMOTE" main
# and the code itself, so the backup repo alone is enough to rebuild
git -C "$APP" push -q -f "$REMOTE" HEAD:refs/heads/code
cd "$ROOT" && rm -rf "$W"

# keep the last 14 dated copies on the server
ls -1d "$ROOT"/20* 2>/dev/null | sort | head -n -14 | xargs -r rm -rf
echo "$(date '+%F %T') backup pushed: $DAY"
