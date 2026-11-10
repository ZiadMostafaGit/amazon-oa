---
title: FastPrep practice
emoji: 🧩
colorFrom: blue
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
---

FastPrep practice: the problem bank, editor and runner, on a free Hugging Face Space.

The code is pulled from https://github.com/ZiadMostafaGit/amazon-oa at build time
(Factory rebuild in Settings picks up the newest). Progress lives in the private
backup repo and is restored on every start, so the Space losing its disk loses nothing.

Secrets (Settings -> Variables and secrets):
- FP_PASSWORD      the login password
- FP_BACKUP_TOKEN  GitHub fine-grained token: amazon-oa-backups only, Contents read+write
