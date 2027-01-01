#!/usr/bin/env bash
# O que a loja de cash vende e o que ainda daria para conseguir sem ela, com os arquivos e os dados do jogo de agora (#1464).
#   bash scripts/midgard/build-test.sh && bash scripts/midgard/loja-relatorio.sh <pasta de saída>
# Do jogo aberto só lê (tar dos NPCs e tabelas, dump do banco). A loja é esvaziada na cópia: rede, banco e map-server próprios, apagados no fim.
# Sai: loja.tsv, banco_a.tsv (como está), banco_b.tsv (sem a loja) e respostas.tsv (para a página de teste do Banco de itens). Formato: laboratorio_loja, no selftest.cpp. Os textos: docs/caixas/loja-relatorio.py.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; OUT="${1:?pasta de saída}"; mkdir -p "$OUT"
DATA="/j/Games/Ragnarok/dados"
export DOCKER_HOST="tcp://127.0.0.1:$(cat "$DATA/nebula/run/docker.sock")"
slim() { MSYS_NO_PATHCONV=1 "$DATA/runtime/bin/docker-slim.exe" "$@"; }
NET=loja-rel; DBC=""; MAPC=""; T="$(mktemp -d)"
PW="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
cleanup() { for c in "$MAPC" "$DBC"; do [ -n "$c" ] && slim rm -f -v "$c" >/dev/null 2>&1; done; slim network rm "$NET" >/dev/null 2>&1; rm -rf "$T"; }
trap cleanup EXIT
echo "== cópia do que o servidor do jogo usa ($(date +%T))"
for _ in 1 2 3; do   # o exec às vezes volta cortado
timeout 60 env MSYS_NO_PATHCONV=1 "$DATA/runtime/bin/docker-slim.exe" exec ragnarok-map sh -c 'cd /rathena && tar -czf - --exclude=conf/import/inter_conf.txt --exclude=conf/import/map_conf.txt db/import npc conf' > "$T/vivo.tgz" </dev/null
gzip -t "$T/vivo.tgz" 2>/dev/null && break; done
gzip -t "$T/vivo.tgz" || { echo "FALHA: a cópia dos arquivos veio incompleta"; exit 1; }
timeout 30 env MSYS_NO_PATHCONV=1 "$DATA/runtime/bin/docker-slim.exe" exec ragnarok-map sh -c "grep -vE '(passw|_pw|_ip|userid)' /rathena/conf/import/map_conf.txt" > "$T/map_conf.txt" </dev/null
RPW="$(tr -d '\r\n' < "$DATA/state/private/mod-reader/renewal.secret")"
IG=(); for t in midgard_metric_hour midgard_event midgard_item_origin midgard_mercado_item picklog zenylog chatlog npclog loginlog atcommandlog branchlog cashlog feedinglog mvplog; do IG+=("--ignore-table-data=ragnarok.$t"); done
timeout 90 env MSYS_NO_PATHCONV=1 "$DATA/runtime/bin/docker-slim.exe" run --rm --network ragnarokmac -e MYSQL_PWD="$RPW" --entrypoint mariadb-dump ragnarokmac/mariadb:11.4 \
  -h ragnarok-db -u ragnarok_mods --single-transaction --skip-lock-tables --no-tablespaces --skip-triggers "${IG[@]}" ragnarok > "$T/db.sql" 2> "$T/db.err" </dev/null
tail -1 "$T/db.sql" | grep -q "Dump completed" || { echo "FALHA: dump incompleto"; head -3 "$T/db.err"; exit 1; }
ls -la "$T" | tail -4
echo "== banco e map-server de teste ($(date +%T))"
slim network create "$NET" >/dev/null
DBC=$(slim run -d --name loja-rel-db --network "$NET" -e MARIADB_PASSWORD="$PW" -e MARIADB_ROOT_PASSWORD="$PW" ragnarokmac/mariadb:11.4 | tr -d '\r\n')
printf '[client]\nhost=127.0.0.1\nuser=ragnarok\npassword=%s\n' "$PW" | slim exec -i "$DBC" sh -c 'umask 077; cat > /tmp/v.cnf'
slim exec "$DBC" sh -c "for i in \$(seq 1 60); do mariadb --defaults-file=/tmp/v.cnf -e 'select 1' ragnarok >/dev/null 2>&1 && exit 0; sleep 1; done; exit 1" || { echo "FALHA: o banco não subiu"; exit 1; }
slim exec -i "$DBC" mariadb --defaults-file=/tmp/v.cnf --default-character-set=utf8mb4 ragnarok < "$T/db.sql" || { echo "FALHA: o banco não entrou"; exit 1; }
MAPC=$(slim run -d --name loja-rel-map --network "$NET" --entrypoint sh ragnarokmac/rathena:20221005 -c 'sleep 900' | tr -d '\r\n')
slim exec -i "$MAPC" sh -c 'cd /rathena && tar -xzf -' < "$T/vivo.tgz"
for _ in 1 2 3; do
  timeout 60 env MSYS_NO_PATHCONV=1 "$DATA/runtime/bin/docker-slim.exe" exec midgard-build sh -c 'strip -o /tmp/map-loja /src/rathena/map-server && gzip -1c /tmp/map-loja' > "$T/bin.gz" </dev/null
  gzip -t "$T/bin.gz" 2>/dev/null && timeout 60 env MSYS_NO_PATHCONV=1 "$DATA/runtime/bin/docker-slim.exe" exec -i "$MAPC" sh -c 'gzip -dc > /rathena/map-loja && chmod +x /rathena/map-loja' < "$T/bin.gz" && break
done
{ for k in login_server char_server map_server ipban_db log_db; do echo "${k}_ip: loja-rel-db"; echo "${k}_id: ragnarok"; echo "${k}_pw: $PW"; echo "${k}_db: ragnarok"; done
  echo "log_db_id: ragnarok"; echo "log_db_pw: $PW"; } | slim exec -i "$MAPC" sh -c 'umask 077; cat > /rathena/conf/import/inter_conf.txt'
printf -- '-\tscript\tLojaRel\t-1,{\nOnInit:\n\tatcommand "@midgard selftest";\n\tend;\n}\n' | slim exec -i "$MAPC" sh -c 'mkdir -p /rathena/npc/test && cat > /rathena/npc/test/loja.txt'
{ cat "$T/map_conf.txt"; echo; echo "npc: npc/test/loja.txt"; } | slim exec -i "$MAPC" sh -c 'cat > /rathena/conf/import/map_conf.txt'
echo "== conta ($(date +%T))"
slim exec "$MAPC" sh -c 'cd /rathena && MGT_LAB=loja timeout 200 ./map-loja --run-once > /tmp/map.log 2>&1; echo "rc=$?"; sed "s/\x1b\[[0-9;]*m//g" /tmp/map.log > /tmp/m.log; grep -aE "MGT|Midgard caixas|fatal|CRASH|Can.t" /tmp/m.log | head -60; wc -l /tmp/*.tsv'
for _ in 1 2 3; do slim exec "$MAPC" cat /tmp/m.log > "$OUT/map.log"; [ -s "$OUT/map.log" ] && break; done
for f in loja banco_a banco_b respostas; do
  for _ in 1 2 3; do slim exec "$MAPC" sh -c "gzip -c /tmp/$f.tsv" > "$T/$f.gz"; gzip -t "$T/$f.gz" 2>/dev/null && break; done
  gzip -dc "$T/$f.gz" > "$OUT/$f.tsv" || { echo "FALHA: $f não veio"; exit 1; }
done
wc -l "$OUT"/*.tsv; echo "== fim ($(date +%T))"
