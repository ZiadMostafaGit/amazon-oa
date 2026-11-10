# Bring the whole site back on a new machine

Everything lives in two private places on GitHub:

| What | Where |
|---|---|
| The code, Dockerfile, compose file, nginx block, all repairs, solutions, chapters and roadmap | `ZiadMostafaGit/amazon-oa` (branch `main`), and also mirrored as branch `code` of the backup repo |
| Your progress (solved problems, saved code, your own test cases, re-solve schedule, solve history) | `ZiadMostafaGit/amazon-oa-backups`, branch `main`: `data/progress.bak.db` (and a readable `data/progress.json`) |
| The live problem bank, including problems FastPrep added after the last commit | `data/fastprep.bak.db` |
| Cached source screenshots | `data/images/` |
| The site password | not backed up on purpose (no secrets in git): you write it into `.env` yourself |

## On any Linux machine with Docker (a new VPS, or your own computer)

```sh
# 1. the code (if the main repo is gone, use the backup's mirror: -b code)
git clone https://github.com/ZiadMostafaGit/amazon-oa.git
cd amazon-oa

# 2. the data
git clone --depth 1 https://github.com/ZiadMostafaGit/amazon-oa-backups.git ../fp-backup
cp ../fp-backup/data/fastprep.bak.db fastprep/fastprep.db      # the newest bank
echo 'FP_PASSWORD=choose-a-password' > .env                   # the login password

# 3. build and start (takes a few minutes the first time)
docker compose up --build -d

# 4. put your progress and screenshots back into the container's data volume
docker cp ../fp-backup/data/progress.bak.db fastprep-practice:/data/progress.db
docker cp ../fp-backup/data/images/. fastprep-practice:/data/images/
docker restart fastprep-practice
```

The app is now on `http://127.0.0.1:8900/`. It is bound to localhost on purpose, so put a
reverse proxy in front of it: `deploy/nginx-site.conf` is the exact nginx block the old
server used (it mounts the app at `/site/`). On your own computer you can simply open
`http://127.0.0.1:8900/` in a browser.

## Without Docker (quick look on a laptop)

```sh
cd amazon-oa/fastprep/practice
cp ../../../fp-backup/data/fastprep.bak.db ../fastprep.db
python3 serve.py --progress-db ../../../fp-backup/data/progress.bak.db --offline
```

C++ needs `g++` installed; Python and SQL work with nothing else.

## Keeping the backup fresh

- On the server, `deploy/nightly-backup.sh` pushes a new snapshot every night (cron,
  03:30). Only the latest snapshot is kept in the repo, so it never grows; the server
  also keeps the last 14 dated copies in `~/fp-backups/`.
- From your own computer, `sh deploy/backup-to-github.sh` does the same on demand.

## Free and card-free: a Hugging Face Space

`deploy/hf/` holds a complete Space (Docker SDK). It builds the code straight from
GitHub, and `hfsync.py` restores your progress from the backup repo on every start and
pushes it back to the branch `live` every 10 minutes, so the Space wiping its disk on a
restart loses nothing. Setup steps are in `deploy/hf/README.md`. When moving back to a
real server, restore `data/progress.bak.db` from the `live` branch if it is newer.
