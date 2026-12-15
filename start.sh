#!/usr/bin/env bash
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Node.js 18+ is required: https://nodejs.org"; exit 1; }
( sleep 1; (open http://localhost:8765/index.html || xdg-open http://localhost:8765/index.html) >/dev/null 2>&1 ) &
node serve.mjs 8765
