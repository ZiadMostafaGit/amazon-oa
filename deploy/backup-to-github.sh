#!/bin/sh
# From your own computer: take a snapshot on the server and push it to the
# private backup repo with YOUR GitHub login (no key on the server needed).
#
#     sh deploy/backup-to-github.sh
#
# Same result as the server's nightly job; see deploy/RESTORE.md.
set -eu
HOST=${HOST:-root@server.logic-leap.ai}
REPO=${REPO:-https://github.com/ZiadMostafaGit/amazon-oa-backups.git}
HERE=$(cd "$(dirname "$0")/.." && pwd)
W=$(mktemp -d)
trap 'rm -rf "$W"' EXIT

ssh "$HOST" 'sh ~/Templates/amazon-oa/deploy/nightly-backup.sh --tar' | tar xf - -C "$W"
cd "$W"
git init -q -b main
git add -A
git -c user.name="fastprep backup" -c user.email="backup@localhost" commit -qm "snapshot $(date +%F) (from $(uname -n))"
git push -q -f "$REPO" main
# the code too, so the backup repo alone can rebuild everything
git -C "$HERE" push -q -f "$REPO" HEAD:refs/heads/code
echo "pushed: $(du -sh "$W" | cut -f1) of data + the code to $REPO"
