#!/usr/bin/env bash
# The steps of .github/workflows/azure.yml.
#   bank     take the problem bank out of the image that runs on Azure now: the
#            one in git is older, and building with it would lose problems
#   test     the whole suite inside the new image, then start it as Azure does
#   deploy   push the image, switch the app to it, and check what answers
set -euo pipefail
RG=practice APP=practice
count() { python3 -c 'import sqlite3,sys; print(sqlite3.connect("file:%s?mode=ro&immutable=1" % sys.argv[1], uri=True).execute("select count(*) from problems").fetchone()[0])' "$1"; }

case "$1" in
bank)
  now=$(az containerapp show -g $RG -n $APP --query "properties.template.containers[0].image" -o tsv)
  case "$now" in docker.io/*)   # only before the first deploy from here
    hub=$(az containerapp secret show -g $RG -n $APP --secret-name hub --query value -o tsv); echo "::add-mask::$hub"
    user=$(az containerapp show -g $RG -n $APP --query "properties.configuration.registries[?server=='docker.io'].username | [0]" -o tsv)
    printf %s "$hub" | docker login -u "$user" --password-stdin docker.io ;;
  esac
  docker pull -q "$now"
  c=$(docker create "$now"); docker cp "$c:/app/fastprep.db" live.db; docker rm "$c" >/dev/null
  live=$(count live.db) git=$(count fastprep/fastprep.db)
  echo "problems online: $live, in git: $git"
  if [ "$live" -ge "$git" ]; then mv live.db fastprep/fastprep.db; else rm live.db; fi ;;

test)
  # a container within a container cannot make the sandbox's namespaces without this
  docker run --rm --privileged --entrypoint python -w /app/practice site:new -W ignore::ResourceWarning -m unittest discover -s tests 2>&1 | tail -60
  want=$(count fastprep/fastprep.db)
  docker run -d --name trial -p 18900:8900 -e FP_PASSWORD=only-for-this-test --memory 2g --cpus 1 site:new >/dev/null
  for n in $(seq 60); do said=$(curl -s -m 5 localhost:18900/api/health || true); [ -n "$said" ] && break; sleep 1; done
  echo "$said" | cut -c1-200; docker rm -f trial >/dev/null
  WANT=$want python3 -c 'import json,os,sys; d=json.loads(sys.argv[1]); assert d["ok"] and d["problems"] >= int(os.environ["WANT"]) > 8000, d' "$said" ;;

deploy)
  docker tag site:new "$IMAGE:$GITHUB_SHA"; docker tag site:new "$IMAGE:latest"
  docker push -q "$IMAGE:$GITHUB_SHA"; docker push -q "$IMAGE:latest"
  # the read-only key for images that the Roadmap already uses
  read=$(az containerapp secret show -g $RG -n roadmap --secret-name hub --query value -o tsv); echo "::add-mask::$read"
  az containerapp registry set -g $RG -n $APP --server ghcr.io --username ZiadMostafaGit --password "$read" -o none
  az containerapp update -g $RG -n $APP --image "$IMAGE:$GITHUB_SHA" -o none
  url=https://$(az containerapp show -g $RG -n $APP --query properties.configuration.ingress.fqdn -o tsv)
  want=$(az containerapp show -g $RG -n $APP --query properties.latestRevisionName -o tsv)
  for n in $(seq 40); do
    said=$(curl -s -m 60 "$url/api/health" || true)
    ready=$(az containerapp show -g $RG -n $APP --query properties.latestReadyRevisionName -o tsv)
    if [ "$ready" = "$want" ]; then case "$said" in *'"ok": true'*) echo "It answers: $(echo "$said" | cut -c1-120)"; exit 0 ;; esac; fi
    sleep 10
  done
  echo "The new version does not answer. Azure keeps the one before it running."; exit 1 ;;
esac
