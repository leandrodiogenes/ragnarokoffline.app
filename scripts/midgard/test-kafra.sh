#!/usr/bin/env bash
# Grava e relê depósitos grandes (Kafra) num char-server e num MariaDB descartáveis.
#   test-kafra.sh <pasta do build: backup/autocaca-build-*>
# Nada aqui toca o servidor do jogo. Protocolo e casos: test-kafra.py.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; BUILD="$1"
DATA="/c/Users/Leandro/AppData/Roaming/Ragnarok Offline"; PORT=16121
export DOCKER_HOST="tcp://127.0.0.1:$(cat "$DATA/nebula/run/docker.sock")"
slim() { MSYS_NO_PATHCONV=1 "$DATA/runtime/bin/docker-slim.exe" "$@"; }
NET=kafra-test; PW="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
FLAG="$(mktemp -u)"
cleanup() { slim rm -f -v kafra-test-char kafra-test-db >/dev/null 2>&1; slim network rm "$NET" >/dev/null 2>&1; rm -f "$FLAG"; }
[ -n "${KEEP:-}" ] || trap cleanup EXIT; cleanup
slim network create "$NET" >/dev/null
slim run -d --name kafra-test-db --network "$NET" -e MARIADB_PASSWORD="$PW" -e MARIADB_ROOT_PASSWORD="$PW" ragnarokmac/mariadb:11.4 >/dev/null
printf '[client]\nhost=127.0.0.1\nuser=ragnarok\npassword=%s\n' "$PW" | slim exec -i kafra-test-db sh -c 'umask 077; cat > /tmp/v.cnf'
slim exec kafra-test-db sh -c "for i in \$(seq 1 90); do mariadb --defaults-file=/tmp/v.cnf -e 'select 1' ragnarok >/dev/null 2>&1 && exit 0; sleep 1; done; exit 1" || { echo "db não subiu"; exit 1; }
cat "$DATA/state/sql/01-main.sql" "$DATA/state/sql/02-logs.sql" | slim exec -i kafra-test-db mariadb --defaults-file=/tmp/v.cnf ragnarok || exit 1
echo 'CREATE TABLE storage_1 LIKE storage;' | slim exec -i kafra-test-db mariadb --defaults-file=/tmp/v.cnf ragnarok
slim run -d --name kafra-test-char --network "$NET" -p "127.0.0.1:$PORT:6121" --entrypoint sh ragnarokmac/rathena:20221005 -c 'sleep 1800' >/dev/null
slim exec -i kafra-test-char sh -c 'cat > /rathena/char-server-kafra && chmod +x /rathena/char-server-kafra' < "$BUILD/char-server"
printf 'Header:\n  Type: INTER_SERVER_DB\n  Version: 1\n\nBody:\n  - ID: 1\n    Name: "Storage 2"\n    Table: storage_1\n    Max: 600\n' | slim exec -i kafra-test-char sh -c 'cat > /rathena/conf/import/inter_server.yml'
for k in login_server ipban_db char_server map_server web_server log_db; do
  echo "${k}_ip: kafra-test-db"; echo "${k}_id: ragnarok"; echo "${k}_pw: $PW"; echo "${k}_db: ragnarok"
done | slim exec -i kafra-test-char sh -c 'umask 077; cat > /rathena/conf/import/inter_conf.txt'
slim exec kafra-test-char sh -c "cd /rathena; nohup /rathena/char-server-kafra >/tmp/char.log 2>&1 </dev/null & sleep 1; echo iniciado"
sleep 8
extra() { # espera o teste pedir e põe uma linha além do teto
  while [ ! -e "$FLAG" ]; do sleep .5; [ -n "$(jobs -rp)" ] || return; done
  echo "INSERT INTO storage_1 (account_id,nameid,amount,identify) VALUES (2000000,501,1,1);" | slim exec -i kafra-test-db mariadb --defaults-file=/tmp/v.cnf ragnarok; rm -f "$FLAG"
}
python "$(cygpath -w "$HERE/test-kafra.py")" $PORT s1 p1 5000 24 18 "$(cygpath -w "$FLAG")" & T=$!
extra; wait $T; RC=$?
slim exec kafra-test-char sh -c "sed 's/\x1b\[[0-9;]*m//g' /tmp/char.log | grep -iE 'error|fatal|storage_stage|not loaded' | sort | uniq -c | head -12"
exit $RC
