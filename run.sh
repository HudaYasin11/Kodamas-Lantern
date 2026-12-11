#!/bin/sh
set -eu
cd "$(dirname "$0")"
python_command="${PYTHON:-python3}"
"$python_command" tools/fetch_pyodide.py
"$python_command" tools/build_manifest.py
exec "$python_command" tools/open_browser.py
