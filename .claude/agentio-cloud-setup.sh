#!/bin/sh
# Agentio cloud setup. Cloud sessions ignore hooks in a repo's settings.json, so this adds them to the user settings,
# pointing at this repo copy (.claude/guards/launch.js, one command per event). Run it from the cloud environment's setup step.
# A home: it also clones the projects agentio.config.json lists under "projects" and installs their packs (decision 0017).
# Safe to run again.
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
node "$HERE/hooks/agentio-user-hooks.js"
node "$HERE/hooks/agentio-packs.js" --user "$ROOT"
