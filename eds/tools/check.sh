#!/bin/sh
# Syntax-check every script, then run the browser tests against the in-memory database stand-in.
set -e
cd "$(dirname "$0")/.."
for f in js/*.js plugins/*.js; do node --check "$f"; done
echo "syntax ok"
python3 tests/run_v2.py
