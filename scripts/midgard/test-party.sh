#!/usr/bin/env bash
# Party do Grupo no char-server (#1737, #1741): limite de nível da EXP dividida, party vazia e troca de líder.
#   test-party.sh <arquivo char-server>
# char-server, login-server e MariaDB descartáveis; nada aqui toca o servidor do jogo. Casos: test-party.py.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; BIN="$1"
DATA="/j/Games/Ragnarok/dados"; PORT=${PORTA:-16122}; X=party-test$PORT   # PORTA=n: mais de um ao mesmo tempo
export DOCKER_HOST="tcp://127.0.0.1:$(cat "$DATA/nebula/run/docker.sock")"
slim() { MSYS_NO_PATHCONV=1 "$DATA/runtime/bin/docker-slim.exe" "$@"; }
NET=$X; PW="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
cleanup() { slim rm -f -v $X-char $X-db >/dev/null 2>&1; slim network rm "$NET" >/dev/null 2>&1; }
trap cleanup EXIT; cleanup
slim network create "$NET" >/dev/null
slim run -d --name $X-db --network "$NET" -e MARIADB_PASSWORD="$PW" -e MARIADB_ROOT_PASSWORD="$PW" ragnarokmac/mariadb:11.4 >/dev/null
printf '[client]\nhost=127.0.0.1\nuser=ragnarok\npassword=%s\n' "$PW" | slim exec -i $X-db sh -c 'umask 077; cat > /tmp/v.cnf'
slim exec $X-db sh -c "for i in \$(seq 1 90); do mariadb --defaults-file=/tmp/v.cnf -e 'select 1' ragnarok >/dev/null 2>&1 && exit 0; sleep 1; done; exit 1" || { echo "db não subiu"; exit 1; }
{ cat "$DATA/state/sql/01-main.sql" "$DATA/state/sql/02-logs.sql"
cat <<'SQL'
CREATE TABLE midgard_grupo_conta (account_id int unsigned NOT NULL PRIMARY KEY, principal_id int unsigned NOT NULL, char_id int unsigned NOT NULL UNIQUE, criado datetime NOT NULL);
INSERT INTO midgard_grupo_conta VALUES (2000005, 2000000, 150006, NOW());
INSERT INTO login (account_id, userid, user_pass, sex, email) VALUES (2000000, 'dono', 'x', 'M', 'a@a.com'), (2000005, 'grp150006', 'x', 'M', 'a@a.com');
INSERT INTO `char` (char_id, account_id, char_num, name, base_level, last_map, party_id) VALUES (150001, 2000000, 0, 'Lider', 275, 'prontera', 0), (150006, 2000005, 0, 'Membro', 257, 'prontera', 0), (150020, 2000030, 0, 'Outro', 99, 'prontera', 30);
INSERT INTO party (party_id, name, exp, item, leader_id, leader_char) VALUES (15, 'Grupo Lider', 0, 0, 2000000, 150001), (30, 'Com gente', 0, 0, 2000030, 150020);
INSERT INTO acc_reg_str (account_id, `key`, `index`, value) VALUES (2000000, '#MG_GRUPO$', 0, '150001,150006');
SQL
} | slim exec -i $X-db mariadb --defaults-file=/tmp/v.cnf ragnarok || exit 1
slim run -d --name $X-char --network "$NET" -p "127.0.0.1:$PORT:6121" --entrypoint sh ragnarokmac/rathena:20221005 -c 'sleep 1800' >/dev/null
slim exec -i $X-char sh -c 'cat > /rathena/char-server-teste && chmod +x /rathena/char-server-teste' < "$BIN"
for k in login_server ipban_db char_server map_server web_server log_db; do
  echo "${k}_ip: $X-db"; echo "${k}_id: ragnarok"; echo "${k}_pw: $PW"; echo "${k}_db: ragnarok"
done | slim exec -i $X-char sh -c 'umask 077; cat > /rathena/conf/import/inter_conf.txt'
printf 'userid: s1\npasswd: p1\nlogin_ip: 127.0.0.1\nchar_ip: 127.0.0.1\npincode_enabled: no\n' | slim exec -i $X-char sh -c 'cat > /rathena/conf/import/char_conf.txt'
slim exec $X-char sh -c "cd /rathena; nohup ./login-server >/tmp/login.log 2>&1 </dev/null & sleep 2; cd /rathena; nohup ./char-server-teste >/tmp/char.log 2>&1 </dev/null & sleep 6; echo iniciado"
sql() { printf '%s\n' "$1" | slim exec -i $X-db mariadb --defaults-file=/tmp/v.cnf -N ragnarok; }
python "$(cygpath -w "$HERE/test-party.py")" $PORT; RC=$?
echo "  contas: $(sql 'SELECT GROUP_CONCAT(char_id,":",account_id,":",party_id ORDER BY char_id SEPARATOR " ") FROM `char`')"
echo "  parties: $(sql 'SELECT GROUP_CONCAT(party_id,":",name,":",leader_id SEPARATOR " | ") FROM party')"
slim exec $X-char sh -c "sed 's/\x1b\[[0-9;]*[mK]//g' /tmp/char.log | grep -iE 'error|fatal|grupo|refused|warning' | sort | uniq -c | head -14"
exit $RC
