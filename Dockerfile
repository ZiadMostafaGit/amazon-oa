# FastPrep practice — 4,596 reported interview problems, an editor, and a
# sandboxed runner, served from one small Python process.
#
# The problem bank is baked in (fastprep/fastprep.db), so the container works
# with no network at all. With network it fetches source screenshots on demand
# and, every FP_SYNC_INTERVAL seconds, pulls newly published problems into that
# baked-in bank - kept across restarts, reset by a rebuild. `--offline` (or
# `--no-sync`) in the CMD turns both off.

FROM python:3.12-alpine

LABEL org.opencontainers.image.title="FastPrep practice" \
      org.opencontainers.image.description="Browse, filter and solve 4,596 reported \
interview problems offline: rendered statements, source screenshots, a Python/C++/Java/Rust/Go/SQL editor \
with Vim keys, and a test runner that executes your code in a bubblewrap sandbox."

# bubblewrap is what isolates user code. Without it the app still runs, but it
# says so on startup and falls back to resource limits only.
RUN apk add --no-cache bubblewrap iptables ip6tables git

# C++ solutions: g++, plus a precompiled <bits/stdc++.h> so a run compiles in
# well under a second instead of three. The header itself sits next to its
# .gch, so a second #include of it (the starter has one) still resolves.
RUN apk add --no-cache g++ \
 && H=$(echo '#include <bits/stdc++.h>' | g++ -std=gnu++23 -x c++ -H -fsyntax-only - 2>&1 | grep -m1 'stdc++.h' | awk '{print $2}') \
 && mkdir -p /usr/local/share/fp-pch/bits \
 && cp "$H" /usr/local/share/fp-pch/bits/stdc++.h \
 && g++ -std=gnu++23 -O2 -pipe -fdiagnostics-color=never -w -x c++-header "$H" \
        -o /usr/local/share/fp-pch/bits/stdc++.h.gch

# Java and Rust solutions. The JDK's class-data archive makes every JVM start
# faster; javac and java are found through PATH.
RUN apk add --no-cache openjdk25-jdk rust \
 && (/usr/lib/jvm/default-jvm/bin/java -Xshare:dump >/dev/null 2>&1 || true)
ENV PATH="/usr/lib/jvm/default-jvm/bin:${PATH}"

# Go solutions. The standard library is compiled once, here, into read-only
# archives; the runner calls the compiler and linker directly against them
# (importcfg), so no run ever writes a build cache another run would read.
RUN apk add --no-cache go \
 && export CGO_ENABLED=0 GOCACHE=/tmp/gobuild HOME=/tmp \
 && go build std \
 && mkdir -p /usr/local/share/fp-gostd/pkg \
 && go list -export -f '{{if .Export}}{{.ImportPath}}={{.Export}}{{end}}' std \
    | while IFS== read -r p f; do \
        d=/usr/local/share/fp-gostd/pkg/$p.a; mkdir -p "$(dirname "$d")"; cp "$f" "$d"; \
        echo "packagefile $p=$d"; \
      done > /usr/local/share/fp-gostd/importcfg \
 && rm -rf /tmp/gobuild \
 && chmod -R a+rX,go-w /usr/local/share/fp-gostd
ENV FP_GOROOT=/usr/lib/go FP_GO_IMPORTCFG=/usr/local/share/fp-gostd/importcfg

# The Rust editor: Clippy checks your code as you type, and rust-analyzer
# (reading the standard library's sources) does completion, hover and quick
# fixes. std's HashMap/HashSet are built on hashbrown, which rust-src leaves
# out; it is fetched at the exact version and checksum in std's Cargo.lock.
COPY docker/fetch-std-deps.py /usr/local/lib/fp-fetch-std-deps.py
RUN apk add --no-cache rust-clippy rust-src rust-analyzer \
 && python3 /usr/local/lib/fp-fetch-std-deps.py "$(readlink -f /usr/lib/rustlib/src/rust/library)" \
        /usr/local/share/fp-ra hashbrown \
 && chmod -R a+rX,go-w /usr/local/share/fp-ra

# The other editors get the same: gopls (Go), jdtls (Java), pyright (Python)
# for completion, hover, signatures and fixes, and ruff for Python's
# likely-bug checks. All read code only, as their own user (fp-ide): not
# nobody, whose process cap the sandbox needs for your threads. See lsp.py.
RUN apk add --no-cache gopls jdtls ruff nodejs \
 && apk add --no-cache --virtual .npm npm \
 && npm install -g --omit=dev --no-audit --no-fund pyright@1.1.414 \
 && npm cache clean --force && rm -rf /root/.npm && apk del .npm \
 && adduser -S -D -H -h /nonexistent -s /sbin/nologin -u 65532 fp-ide

WORKDIR /app
COPY fastprep/practice/ /app/practice/
COPY fastprep/fastprep.py /app/fastprep.py
COPY fastprep/fastprep.db /app/fastprep.db

# progress.db, the image cache and any solutions you add live here
VOLUME /data
ENV FP_DATA=/data
# Set FP_BASE_PATH (e.g. /site) only if a reverse proxy forwards its mount
# prefix verbatim; serve.py reads it and strips the prefix from every route.
ENV FP_BASE_PATH=""

EXPOSE 8900
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:8900/api/health >/dev/null || exit 1

COPY docker/entrypoint.sh /usr/local/bin/fp-entrypoint
WORKDIR /app/practice
# tini as PID 1 reaps orphaned processes (a server's helpers, timed-out health
# checks) that python would leave as zombies; unbuffered output reaches
# `docker logs` as it happens (and the watchdog's stack dump with it)
RUN apk add --no-cache tini
ENV PYTHONUNBUFFERED=1
ENTRYPOINT ["/sbin/tini", "--", "/usr/local/bin/fp-entrypoint"]
CMD ["python", "serve.py", "--host", "0.0.0.0", "--port", "8900", \
     "--progress-db", "/data/progress.db", "--image-cache", "/data/images"]
