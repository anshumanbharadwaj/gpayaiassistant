#!/bin/sh
set -eu
cd "$(dirname "$0")"
python3 -m venv .venv
.venv/bin/python -m pip install --upgrade pip
.venv/bin/python -m pip install -r speech/requirements.txt
printf '\nLocal speech dependencies installed. Run npm start. Models download lazily on first use.\n'
