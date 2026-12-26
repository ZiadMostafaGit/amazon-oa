#!/usr/bin/env bash
# Put the practice site on Azure Container Apps. Run it in Azure Cloud Shell
# (https://shell.azure.com, Bash), signed in to your own account.
#
#   bash setup.sh          create everything, or bring it up to date
#   bash setup.sh link     print a 6-hour upload link for move-data.sh
#   bash setup.sh delete   remove everything this made, saved progress too
#
# It asks for the secrets and hands them to Azure only; nothing is written to
# a file that stays. Costs: $0 while asleep except the storage folder (cents),
# and 50 free hours a month at this size (1 CPU, 2 GB).
set -euo pipefail
RG=practice APP=practice ENVN=practice-env SHARE=keep
IMAGE=${IMAGE:-docker.io/ziadmostafa2003/fastprep-practice:latest}
HUB_USER=${HUB_USER:-ziadmostafa2003}
SUB=$(az account show --query id -o tsv)
SA=practice$(printf %s "$SUB" | sha1sum | cut -c1-12)     # unique, and the same every run

if [ "${1:-}" = delete ]; then
  read -rp "This deletes the site AND the progress saved in Azure. Type delete to go on: " a
  [ "$a" = delete ] && az group delete -n $RG --yes && echo "Deleted."
  exit
fi
key() { az storage account keys list -g $RG -n "$SA" --query '[0].value' -o tsv; }
if [ "${1:-}" = link ]; then
  end=$(date -u -d '+6 hours' +%Y-%m-%dT%H:%MZ)
  sas=$(az storage share generate-sas --account-name "$SA" --account-key "$(key)" -n $SHARE \
        --permissions rcwl --expiry "$end" --https-only -o tsv)
  echo "Works until $end. Whoever has it can write to the folder: paste it only into move-data.sh."
  echo "https://$SA.file.core.windows.net/$SHARE?$sas"
  exit
fi

echo "Account: $(az account show --query name -o tsv)"
for p in Microsoft.App Microsoft.Storage; do az provider register -n $p --wait; done

if [ "$(az group exists -n $RG)" = true ]; then
  LOC=$(az group show -n $RG --query location -o tsv)
else
  # student accounts may only use a few regions; the policy says which
  OK=$(az policy assignment list --query "[].parameters.listOfAllowedLocations.value[]" -o tsv 2>/dev/null | sort -u || true)
  [ -n "$OK" ] && { echo "Regions your account may use:"; echo "$OK"; }
  LOC=$(printf '%s\n' "$OK" | head -1)
  read -rp "Region [${LOC:-westeurope}]: " a; LOC=${a:-${LOC:-westeurope}}
  az group create -n $RG -l "$LOC" -o none
fi

echo "Storage folder..."
az storage account create -g $RG -n "$SA" -l "$LOC" --sku Standard_LRS --kind StorageV2 \
  --min-tls-version TLS1_2 --allow-blob-public-access false -o none
az storage share-rm create -g $RG --storage-account "$SA" -n $SHARE --quota 10 -o none

echo "Container Apps environment (a few minutes the first time)..."
az extension add -n containerapp --upgrade -y --only-show-errors
# asked for by name: left to choose, Azure may make an "express" environment,
# which cannot attach a storage folder
make_env() { az containerapp env create -g $RG -n $ENVN -l "$LOC" --environment-mode WorkloadProfiles --logs-destination none -o none; }
attach() {
  az containerapp env storage set -g $RG -n $ENVN --storage-name keep --access-mode ReadWrite \
    --azure-file-account-name "$SA" --azure-file-share-name $SHARE \
    --azure-file-account-key "$(key)" -o none 2>&1
}
az containerapp env show -g $RG -n $ENVN -o none 2>/dev/null || make_env
if ! said=$(attach); then
  case "$said" in *ExpressEnvironment*) ;; *) echo "$said"; exit 1 ;; esac
  apps=$(az containerapp list -g $RG --query 'length(@)' -o tsv)
  [ "$apps" = 0 ] || { echo "The environment $ENVN is an express one and holds apps; not touching it."; exit 1; }
  echo "Replacing the empty express environment with a normal one (several minutes)..."
  az containerapp env delete -g $RG -n $ENVN --yes -o none
  make_env
  said=$(attach) || { echo "$said"; exit 1; }
fi

ask() { local v; read -rsp "$1: " v; echo >&2; printf %s "$v"; }
echo "Secrets (nothing shows while you type):"
HUB=$(ask "Docker Hub access token, read-only")
PW=$(ask "Password for the site")
[ ${#PW} -ge 10 ] || { echo "Use at least 10 characters: this address is public."; exit 1; }
SES=$(ask "FP_SESSION, for members-only problems (Enter for none)")
export HUB PW SES IMAGE HUB_USER LOC ENVID=$(az containerapp env show -g $RG -n $ENVN --query id -o tsv)

F=$(mktemp); chmod 600 "$F"; trap 'rm -f "$F"' EXIT
# JSON is YAML; python does the quoting
python3 - > "$F" <<'E'
import json, os
e = os.environ
secrets = [{"name": "hub", "value": e["HUB"]}, {"name": "password", "value": e["PW"]}]
env = [{"name": "FP_PASSWORD", "secretRef": "password"}, {"name": "FP_KEEP_DIR", "value": "/keep"},
       {"name": "FP_PROXY", "value": "azure"}]
if e["SES"]:
    secrets.append({"name": "session", "value": e["SES"]})
    env.append({"name": "FP_SESSION", "secretRef": "session"})
print(json.dumps({"location": e["LOC"], "type": "Microsoft.App/containerApps", "properties": {
    "environmentId": e["ENVID"],
    "configuration": {
        "activeRevisionsMode": "Single", "secrets": secrets,
        "ingress": {"external": True, "targetPort": 8900, "transport": "auto", "allowInsecure": False},
        "registries": [{"server": "docker.io", "username": e["HUB_USER"], "passwordSecretRef": "hub"}]},
    "template": {
        "terminationGracePeriodSeconds": 60,
        "containers": [{
            "name": "practice", "image": e["IMAGE"], "env": env,
            "args": ["python", "serve.py", "--host", "0.0.0.0", "--port", "8900",
                     "--progress-db", "/data/progress.db", "--image-cache", "/keep/images"],
            "resources": {"cpu": 1.0, "memory": "2Gi"},
            "volumeMounts": [{"volumeName": "keep", "mountPath": "/keep"}]}],
        # never two at once: they would save over each other
        "scale": {"minReplicas": 0, "maxReplicas": 1, "cooldownPeriod": 1800,
                  "rules": [{"name": "http", "http": {"metadata": {"concurrentRequests": "100"}}}]},
        # 0700: the code you run in the editor runs as another user and must not reach it
        "volumes": [{"name": "keep", "storageType": "AzureFile", "storageName": "keep",
                     "mountOptions": "uid=0,gid=0,dir_mode=0700,file_mode=0600"}]}}}))
E
echo "The site..."
if az containerapp show -g $RG -n $APP -o none 2>/dev/null; then
  az containerapp update -g $RG -n $APP --yaml "$F" -o none
else
  az containerapp create -g $RG -n $APP --yaml "$F" -o none
fi
echo
az containerapp show -g $RG -n $APP --query "{turnsOffAfterSeconds:properties.template.scale.cooldownPeriod, fewest:properties.template.scale.minReplicas, most:properties.template.scale.maxReplicas}" -o table
echo "Your site: https://$(az containerapp show -g $RG -n $APP --query properties.configuration.ingress.fqdn -o tsv)"
echo "Now set a budget alert: portal > Cost Management > Budgets > Add, 5 dollars a month."
