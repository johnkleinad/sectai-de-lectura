#!/usr/bin/env bash
# Base de datos local para desarrollo: PostgreSQL 16 en el puerto 5544, dentro de .pgdata
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=${PG_BIN:-/usr/lib/postgresql/16/bin}; DATA=${PGDATA_DIR:-$PWD/.pgdata}; PORT=${PGPORT_LOCAL:-5544}
RUN=""; if [ "$(id -u)" = 0 ]; then RUN="runuser -u postgres --"; mkdir -p "$DATA"; chown postgres "$DATA"; fi
[ -f "$DATA/PG_VERSION" ] || $RUN "$BIN/initdb" -D "$DATA" -U postgres -A trust >/dev/null
$RUN "$BIN/pg_ctl" -D "$DATA" status >/dev/null 2>&1 || $RUN "$BIN/pg_ctl" -D "$DATA" -w -l "$DATA/log" -o "-p $PORT -k /tmp -h 127.0.0.1" start >/dev/null
echo "postgres://postgres@127.0.0.1:$PORT/postgres"
