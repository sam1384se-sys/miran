#!/bin/bash
# Makes the package for an ordinary server: server/pack.sh <out.zip> [miran.db to start with]
# Without the second file the package holds no data. Keys and passwords are never inside; they are settings of the server.
set -euo pipefail; cd "$(dirname "$0")/.."; out=$(realpath -m "$1"); t=$(mktemp -d); trap 'rm -rf "$t"' EXIT
mkdir -p "$t/backup"; cp -r src public migrations server "$t/"; cp -r backup/migrations "$t/backup/"; mv "$t/server/liara.json" "$t/liara.json"
printf '{\n  "name": "miran",\n  "version": "1.0.0",\n  "private": true,\n  "type": "module",\n  "scripts": { "start": "node server/main.mjs" },\n  "engines": { "node": ">=22.13" }\n}\n' > "$t/package.json"
[ -z "${2:-}" ] || { mkdir "$t/seed"; cp "$2" "$t/seed/miran.db"; }
rm -f "$out"; (cd "$t"; zip -qr "$out" .); ls -la "$out"
