#!/bin/sh
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || { echo "Node.js fehlt (https://nodejs.org, die LTS-Version)."; exit 1; }
exec node server.mjs
