#!/usr/bin/env bash
# ВРЕМЕННЫЙ debug-скрипт для диагностики CI (убрать после починки)
echo "[debug-server] PWD=$(pwd)"
echo "[debug-server] GGVAULT_DB_PATH=${GGVAULT_DB_PATH:-<unset>}  TMPDIR=${TMPDIR:-<unset>}  TMP=${TMP:-<unset>}"
echo "[debug-server] файлы до старта:"; ls -la /tmp/ggvault-e2e.db* 2>/dev/null || echo "  (нет)"
( while true; do ls -la /tmp/ggvault-e2e.db* 2>/dev/null || echo "$(date +%T) - файлов нет"; sleep 3; done ) > /tmp/db-watch.log 2>&1 &
WATCH=$!
python -m uvicorn server.main:app --host 127.0.0.1 --port 8010
kill $WATCH 2>/dev/null
