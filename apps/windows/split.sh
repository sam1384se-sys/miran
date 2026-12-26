#!/bin/bash
# Usage: ./split.sh <installer.exe> <setup|setup-win7>  -> public/app/<name>/{0,1,..}.bin + info.json
set -e; F=$(realpath "$1"); N=${2:?name}; cd "$(dirname "$0")/../../public/app"; rm -rf "./$N"; mkdir "$N"
split -b 25165824 -d -a 1 --additional-suffix=.bin "$F" "$N/"
echo "{\"size\":$(stat -c %s "$F"),\"part\":25165824,\"tag\":\"$(sha256sum "$F" | cut -c1-20)\"}" > "$N/info.json"
