"""Fetch the crates.io crates the Rust standard library is built on, for
rust-analyzer (the editor's Rust completions). Run once, at image build.

rust-src ships the library's own sources but not its crates.io dependencies;
without hashbrown, rust-analyzer cannot see through std's HashMap and HashSet
(they wrap hashbrown's), and every type that touches one becomes unknown.

The exact versions and sha256 checksums come from the library's Cargo.lock,
so what is unpacked is what std was built against, byte for byte.

    python3 fetch-std-deps.py <library dir> <out dir> [crate ...]
"""
import hashlib
import io
import os
import re
import sys
import tarfile
import urllib.request


def locked(lock_text: str, name: str):
    for block in lock_text.split("[[package]]"):
        if re.search(r'^name = "%s"$' % re.escape(name), block, re.M):
            ver = re.search(r'^version = "([^"]+)"', block, re.M)
            sha = re.search(r'^checksum = "([0-9a-f]{64})"', block, re.M)
            if ver and sha:
                return ver.group(1), sha.group(1)
    raise SystemExit("%s: not in Cargo.lock with a checksum" % name)


def main():
    lib, out = sys.argv[1], sys.argv[2]
    names = sys.argv[3:] or ["hashbrown"]
    lock = open(os.path.join(lib, "Cargo.lock")).read()
    os.makedirs(out, exist_ok=True)
    for name in names:
        ver, sha = locked(lock, name)
        url = "https://static.crates.io/crates/%s/%s-%s.crate" % (name, name, ver)
        data = urllib.request.urlopen(url, timeout=60).read()
        got = hashlib.sha256(data).hexdigest()
        if got != sha:
            raise SystemExit("%s %s: checksum %s, Cargo.lock says %s" % (name, ver, got, sha))
        dest = os.path.join(out, name)
        with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
            prefix = "%s-%s/" % (name, ver)
            for m in tar.getmembers():
                if not m.name.startswith(prefix) or not (m.isfile() or m.isdir()):
                    continue
                rel = m.name[len(prefix):]
                if not rel or ".." in rel.split("/"):
                    continue
                path = os.path.join(dest, rel)
                if m.isdir():
                    os.makedirs(path, exist_ok=True)
                    continue
                os.makedirs(os.path.dirname(path), exist_ok=True)
                with open(path, "wb") as f:
                    f.write(tar.extractfile(m).read())
        print("%s %s -> %s" % (name, ver, dest))


if __name__ == "__main__":
    main()
