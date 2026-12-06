#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo ""
  echo "  Node.js is not installed."
  echo "  Download the LTS version from https://nodejs.org , install it, then run this again."
  echo ""
  open "https://nodejs.org/en/download"
  read -n 1 -s -r -p "Press any key to close"
  exit 1
fi
if [ ! -d node_modules ]; then
  echo "Installing game files for the first time..."
  npm install --no-audit --no-fund
fi
node server.js
