#!/bin/sh
# User code runs as `nobody` (uid 65534) when the kernel refuses the
# namespaces bubblewrap needs. This rule makes the network unreachable for
# that user: every packet it sends is rejected, while the server itself
# (root) can still sync problems and fetch screenshots. Needs NET_ADMIN
# (docker-compose.yml); without it the app runs and says the network is open.
rm -f /run/fp-netblock
ok=1
for t in iptables ip6tables; do
  command -v $t >/dev/null 2>&1 || { ok=0; continue; }
  $t -C OUTPUT -m owner --uid-owner 65534 -j REJECT 2>/dev/null \
    || $t -A OUTPUT -m owner --uid-owner 65534 -j REJECT 2>/dev/null \
    || ok=0
done
if [ "$ok" = 1 ]; then
  touch /run/fp-netblock
  echo "entrypoint: network blocked for the sandbox user"
else
  echo "entrypoint: could not add the firewall rule (no NET_ADMIN?); sandbox user keeps network"
fi
exec "$@"
