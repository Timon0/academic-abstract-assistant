#!/bin/sh
# Runs before nginx renders its config templates: refuse to start without an API key
# instead of serving an app whose every review fails.
if [ -z "${GEMINI_API_KEY:-}" ]; then
  echo "ERROR: GEMINI_API_KEY is not set. Pass it as an environment variable." >&2
  exit 1
fi
case "$GEMINI_API_KEY" in
  *[!A-Za-z0-9._-]*)
    echo "ERROR: GEMINI_API_KEY contains unexpected characters." >&2
    exit 1
    ;;
esac
