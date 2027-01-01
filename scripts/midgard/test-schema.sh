#!/usr/bin/env bash
# Testa as migrações do Midgard com map-server --run-once contra um MariaDB descartável.
# Nada aqui toca o servidor do jogo: rede, banco e map-server próprios, removidos no fim.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DATA="/j/Games/Ragnarok/dados"
export DOCKER_HOST="tcp://127.0.0.1:$(cat "$DATA/nebula/run/docker.sock")"
slim() { MSYS_NO_PATHCONV=1 "$DATA/runtime/bin/docker-slim.exe" "$@"; }
# MGT_SUFIXO=x: nomes próprios de rede e containers, para rodar mais de um teste ao mesmo tempo.
NET=midgard-test${MGT_SUFIXO:-}; DBC=""; MAPC=""
PW="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
cleanup() {
  [ -n "$MAPC" ] && slim rm -f -v "$MAPC" >/dev/null 2>&1
  [ -n "$DBC" ] && slim rm -f -v "$DBC" >/dev/null 2>&1
  slim network rm "$NET" >/dev/null 2>&1
}
trap cleanup EXIT
# Sobras de uma rodada interrompida: só os dois nomes deste script, pelo ID (ver backup.sh).
for id in $(slim ps -a --format '{{json .}}' | grep -E '"/midgard-test-(db|map)'"${MGT_SUFIXO:-}"'"' | grep -oE '"Id":"[0-9a-f]+"' | cut -d'"' -f4); do
  slim rm -f -v "$id" >/dev/null 2>&1
done
slim network rm "$NET" >/dev/null 2>&1
slim network create "$NET" >/dev/null

DBC=$(slim run -d --name midgard-test-db${MGT_SUFIXO:-} --network "$NET" -e MARIADB_PASSWORD="$PW" -e MARIADB_ROOT_PASSWORD="$PW" ragnarokmac/mariadb:11.4 | tr -d '\r\n')
printf '[client]\nhost=127.0.0.1\nuser=ragnarok\npassword=%s\n' "$PW" | slim exec -i "$DBC" sh -c 'umask 077; cat > /tmp/v.cnf'
slim exec "$DBC" sh -c "for i in \$(seq 1 90); do mariadb --defaults-file=/tmp/v.cnf -e 'select 1' ragnarok >/dev/null 2>&1 && exit 0; sleep 1; done; exit 1" || { echo "db não subiu"; exit 1; }
cat "$DATA/state/sql/01-main.sql" "$DATA/state/sql/02-logs.sql" | slim exec -i "$DBC" mariadb --defaults-file=/tmp/v.cnf ragnarok || { echo "schema base falhou"; exit 1; }
slim exec -i "$DBC" mariadb --defaults-file=/tmp/v.cnf ragnarok < "$(find "$HERE/../../vendor/rathena/sql-files" -name upgrade_20261005.sql | head -1)" || { echo "mod_store falhou"; exit 1; }
sql() { printf '%s\n' "$1" | slim exec -i "$DBC" mariadb --defaults-file=/tmp/v.cnf -N ragnarok; }
echo "tabelas base: $(sql "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='ragnarok'")"

MAPC=$(slim run -d --name midgard-test-map${MGT_SUFIXO:-} --network "$NET" --entrypoint sh ragnarokmac/rathena:20221005 -c 'sleep 1800' | tr -d '\r\n')
# O encadeamento exec|exec às vezes trava: passa por arquivo, sem símbolos de debug, com limite de tempo.
BIN="$(mktemp)"
for try in 1 2 3; do
  timeout 60 env MSYS_NO_PATHCONV=1 "$DATA/runtime/bin/docker-slim.exe" exec midgard-build sh -c "strip -o /tmp/map-test${MGT_SUFIXO:-} /src/rathena/map-server && gzip -1c /tmp/map-test${MGT_SUFIXO:-}" > "$BIN" && gzip -t "$BIN" 2>/dev/null     && timeout 60 env MSYS_NO_PATHCONV=1 "$DATA/runtime/bin/docker-slim.exe" exec -i "$MAPC" sh -c 'gzip -dc > /rathena/map-server-midgard && chmod +x /rathena/map-server-midgard' < "$BIN" && break
  echo "transferência do binário falhou ($try)"
done
rm -f "$BIN"
slim exec "$MAPC" sh -c 'test -s /rathena/map-server-midgard && head -c 4 /rathena/map-server-midgard | grep -q ELF'   || { echo "FALHA: binário do map-server não chegou ao container de teste (rode build-test.sh)"; exit 1; }
# Itens nativos (Caixa de Itens, #187): a mesma tabela base que o bake-bounty-image.py põe na imagem.
# Copia um arquivo do container; o exec às vezes volta vazio, então confere o tamanho e tenta de novo.
pull() { local n; for n in 1 2 3 4 5; do slim exec "$MAPC" cat "$1" > "$2"; [ -s "$2" ] && [ "$(stat -c %s "$2")" = "$(slim exec "$MAPC" stat -c %s "$1" | tr -d '\r\n')" ] && return 0; sleep 1; done; echo "FALHA: não consegui copiar $1"; exit 1; }
DBT="$(mktemp -d)"; mkdir -p "$DBT/db/re" "$DBT/db/pre-re" "$DBT/npc"
for era in re pre-re; do pull "/rathena/db/$era/item_db.yml" "$DBT/db/$era/item_db.yml"; done
python "$(cygpath -w "$HERE/../apply-caixa-server.py")" "$(cygpath -w "$HERE/../..")" "$(cygpath -w "$DBT")" || { echo "FALHA: apply-caixa-server"; exit 1; }
# Cozinha (#1250): itens, temperos por mapa e poções.
for f in map_drops.yml produce_db.txt; do pull "/rathena/db/re/$f" "$DBT/db/re/$f"; done
python "$(cygpath -w "$HERE/../apply-cozinha-server.py")" "$(cygpath -w "$HERE/../..")" "$(cygpath -w "$DBT")" || { echo "FALHA: apply-cozinha-server"; exit 1; }
python "$(cygpath -w "$HERE/../apply-ferreiro-server.py")" "$(cygpath -w "$HERE/../..")" "$(cygpath -w "$DBT")" || { echo "FALHA: apply-ferreiro-server"; exit 1; }
python "$(cygpath -w "$HERE/../apply-tecelao-server.py")" "$(cygpath -w "$HERE/../..")" "$(cygpath -w "$DBT")" || { echo "FALHA: apply-tecelao-server"; exit 1; }
for f in map_drops.yml produce_db.txt; do slim exec -i "$MAPC" sh -c "cat > /rathena/db/re/$f" < "$DBT/db/re/$f"; done
# status.yml: o do rAthena, que a imagem nova leva; a instalada pode ter o da Cozinha antiga (#1252).
slim exec -i "$MAPC" sh -c "cat > /rathena/db/re/status.yml" < "$HERE/../../vendor/rathena/db/re/status.yml"
for era in re pre-re; do slim exec -i "$MAPC" sh -c "cat > /rathena/db/$era/item_db.yml" < "$DBT/db/$era/item_db.yml"; done
# Correções de monstros (#386, gramas do hero_dun1 viram plantas): a mesma tabela do bake-bounty-image.py.
pull /rathena/db/re/mob_db_world.yml "$DBT/db/re/mob_db_world.yml"
python "$(cygpath -w "$HERE/../apply-mobfix-server.py")" "$(cygpath -w "$HERE/../..")" "$(cygpath -w "$DBT")" || { echo "FALHA: apply-mobfix-server"; exit 1; }
slim exec -i "$MAPC" sh -c "cat > /rathena/db/re/mob_db_world.yml" < "$DBT/db/re/mob_db_world.yml"
# Mapas nativos e tabelas *_nativo (dungeons próprias, #1415): o que o bake-bounty-image.py põe na imagem.
mkdir -p "$DBT/conf"; NAT="db/re/map_cache.dat db/map_index.txt conf/maps_athena.conf db/item_db.yml db/mob_db.yml npc/scripts_custom.conf"
for f in $NAT; do pull "/rathena/$f" "$DBT/$f"; done
for s in mapas eventos; do python "$(cygpath -w "$HERE/../apply-$s-server.py")" "$(cygpath -w "$HERE/../..")" "$(cygpath -w "$DBT")" || { echo "FALHA: apply-$s-server"; exit 1; }; done
for f in $NAT db/re/item_db_nativo.yml db/re/mob_db_nativo.yml; do slim exec -i "$MAPC" sh -c "cat > /rathena/$f" < "$DBT/$f"; done
# NPCs do arpg_hub (#1506): moram no Editor de NPCs; os da imagem instalada podem ser os antigos.
slim exec "$MAPC" sh -c "sed -i '/native_mods.arpg/d' /rathena/npc/scripts_custom.conf"
# NPC vendedor (#189): carrega junto para conferir o script (o boot acusa erro de sintaxe no log).
slim exec -i "$MAPC" sh -c 'mkdir -p /rathena/npc/native_mods/caixa && cat > /rathena/npc/native_mods/caixa/caixa.txt && echo "npc: npc/native_mods/caixa/caixa.txt" >> /rathena/conf/import/map_conf.txt' < "$DBT/npc/native_mods/caixa/caixa.txt"
# Cartões de EXP (#1670): o NPC de agora por cima do que veio na imagem instalada.
tr -d '\r' < "$HERE/../../patches/expcard/server/npc/expcard.txt" | slim exec -i "$MAPC" sh -c 'cat > /rathena/npc/native_mods/expcard/expcard.txt'
rm -rf "$DBT"
{
  for k in login_server char_server map_server ipban_db log_db; do
    echo "${k}_ip: midgard-test-db${MGT_SUFIXO:-}"; echo "${k}_id: ragnarok"; echo "${k}_pw: $PW"; echo "${k}_db: ragnarok"
  done
  echo "map_query_server_id: ragnarok"; echo "map_query_server_pw: $PW"
  echo "log_query_db_id: ragnarok"; echo "log_query_db_pw: $PW"
} | sed 's/_db_db: /_db_db: /' | slim exec -i "$MAPC" sh -c 'umask 077; cat > /rathena/conf/import/inter_conf.txt'

run_map() { # $1 = rótulo
  slim exec "$MAPC" sh -c 'cd /rathena && timeout 600 ./map-server-midgard --run-once > /tmp/map.log 2>&1; echo "rc=$?"' | tail -1
  slim exec "$MAPC" sh -c "sed 's/\x1b\[[0-9;]*m//g' /tmp/map.log | grep -iE 'midgard|SQL|fatal' | head -20" | sed "s/^/  [$1] /"
}

echo "== caso 1: banco sem Midgard"
run_map 1
# MGT_RAPIDO=1: só o caso 5 (selftest), para depurar. A conferência final roda sem isto.
if [ -z "${MGT_RAPIDO:-}" ]; then
echo "  versão: $(sql "SELECT CONCAT(module,' v',version) FROM midgard_schema")"
echo "  tabelas: $(sql "SELECT GROUP_CONCAT(table_name ORDER BY table_name), GROUP_CONCAT(DISTINCT engine) FROM information_schema.tables WHERE table_schema='ragnarok' AND table_name LIKE 'midgard%'")"
sql "INSERT INTO midgard_event (operation_id,event_type,source,created_at,payload) VALUES ('t-1','test','test',UTC_TIMESTAMP(3),'{\"ok\":1}');"

echo "== caso 2: segunda subida (nada a aplicar, dados preservados)"
# Itens criados no editor (#940): um ativo (cópia do 2220), um desativado do zero, um rascunho e um excluído
sql "INSERT INTO midgard_itemedit_novo VALUES (2900000,1,2220,'armadura','Teste_A',NULL,'x',UTC_TIMESTAMP()),(2900001,2,0,'arma','Teste_B',NULL,'x',UTC_TIMESTAMP()),(2900002,0,0,'etc','','n=Rasc','x',UTC_TIMESTAMP()),(2900003,3,0,'etc','Teste_D',NULL,'x',UTC_TIMESTAMP()); INSERT INTO midgard_itemedit_item (item_id,n,s,x,versao,por,at) VALUES (2900000,'Teste','bonus%20bStr%2C2%3B','w.70',1,'x',UTC_TIMESTAMP()),(2900001,'Teste','bonus%20bStr%2C2%3B',NULL,2,'x',UTC_TIMESTAMP());"
run_map 2
slim exec "$MAPC" sh -c 'grep -q "editor de itens com 2 item(ns) criado(s)" /tmp/map.log && ! grep -qi "compila mais\|sumiu do item_db\|campo inv" /tmp/map.log' && echo "  editor: itens criados voltam no boot" || echo "FALHA: itens criados no editor não voltaram no boot"
sql "DELETE FROM midgard_itemedit_novo; DELETE FROM midgard_itemedit_item"
echo "  eventos preservados: $(sql "SELECT COUNT(*) FROM midgard_event")"
echo "  json inválido recusado: $(sql "INSERT INTO midgard_event (operation_id,event_type,source,created_at,payload) VALUES ('t-2','test','test',UTC_TIMESTAMP(3),'nao-json');" 2>&1 | grep -c CONSTRAINT)"
echo "  duplicata ignorada: $(sql "INSERT IGNORE INTO midgard_event (operation_id,event_type,source,created_at) VALUES ('t-1','test','test',UTC_TIMESTAMP(3)); SELECT ROW_COUNT();")"

echo "== caso 3: banco com versão mais nova que o binário"
ATUAL=$(sql "SELECT version FROM midgard_schema WHERE module='core'")
sql "UPDATE midgard_schema SET version=99 WHERE module='core'"
run_map 3
echo "== caso 3b: banco em v1 (como o do jogo em 2026-12-06) sobe para a versão atual sem perder linhas"
# Em v1 só existiam estas tabelas: as outras saem, senão o passo 24 (ALTER) acha a coluna que já está lá e a migração para em v23.
velhas=$(sql "SELECT GROUP_CONCAT(table_name) FROM information_schema.tables WHERE table_schema='ragnarok' AND table_name LIKE 'midgard%' AND table_name NOT IN ('midgard_schema','midgard_event','midgard_item_origin','midgard_config','midgard_config_history','midgard_metric_hour')")
sql "SET SESSION foreign_key_checks=0; DROP TABLE $velhas"
sql "ALTER TABLE midgard_item_origin DROP COLUMN detail; INSERT INTO midgard_item_origin (unique_id,nameid,origin,created_at) VALUES (1,1201,'gm',UTC_TIMESTAMP(3)); DROP TABLE midgard_metric_hour; INSERT INTO midgard_event (operation_id,event_type,source,account_id,char_id,map,created_at,payload) VALUES ('h1','refine.attempt','refine',2,150001,'prontera','2026-12-07 04:10:00','{\"target\":10,\"hit\":0,\"ore\":984,\"dust\":10}'),('h2','refine.attempt','refine',2,150001,'prontera','2026-12-07 04:20:00','{\"target\":10,\"hit\":1,\"ore\":984,\"ores\":3,\"dust\":10,\"zeny\":5000}'),('h3','recycling.auto','recycling',2,150001,'prontera','2026-12-07 04:30:00','{\"dust\":7,\"card\":2,\"items\":[{},{}]}'),('h4','cards.move','cards',2,150001,'prontera','2026-12-07 04:30:00','{\"cost\":3}'); UPDATE midgard_schema SET version=1 WHERE module='core'"
run_map 3b
echo "  v1 migrado: $(sql "SELECT CONCAT('v',(SELECT version FROM midgard_schema WHERE module='core'),' linhas=',COUNT(*),' detail=[',MAX(detail),']') FROM midgard_item_origin")"
v=$(sql "SELECT version FROM midgard_schema WHERE module='core'"); [ "$v" = "$ATUAL" ] || echo "FALHA: a migração parou em v$v, esperado v$ATUAL"

echo "  histórico das oficinas: $(sql "SELECT GROUP_CONCAT(CONCAT_WS(':',metric,kind,detail,qty,amount_in,amount_out) ORDER BY metric,kind SEPARATOR ' ') FROM midgard_metric_hour WHERE char_id=150001")"
hist=$(sql "SELECT COUNT(*) FROM midgard_metric_hour WHERE char_id=150001"); [ "$hist" = 8 ] || echo "FALHA: histórico das oficinas com $hist linhas, esperado 8"

echo "== caso 4: script de remoção e nova subida"
# Lido do repositório (o encadeamento exec|exec do docker-slim falha de vez em quando).
slim exec -i "$DBC" mariadb --defaults-file=/tmp/v.cnf ragnarok < "$HERE/../../third-party/midgard/files/sql-files/midgard/core_v1_down.sql"   || { echo "FALHA: script de remoção não rodou"; exit 1; }
left=$(sql "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='ragnarok' AND table_name LIKE 'midgard%'")
echo "  tabelas após remoção: $left"
[ "$left" = "0" ] || { echo "FALHA: remoção deixou tabelas"; exit 1; }
echo "  tabelas base intactas: $(sql "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='ragnarok'")"
# Favoritos do mod world-map-teleport: o passo 23 (Atlas) traz os de personagem e os globais.
sql "INSERT INTO ragnarok.char (char_id,account_id,name) VALUES (7,7,'Atlas'); INSERT INTO mod_store (mod_name,scope,owner,path,kind,num) VALUES ('world-map-teleport',2,7,'worldfav.prontera','i',1),('world-map-teleport',0,0,'worldfav.payon','i',1);"
run_map 4
atl=$(sql "SELECT GROUP_CONCAT(CONCAT(account_id,':',char_id,':',map) ORDER BY char_id) FROM midgard_atlas_fav WHERE account_id=7")
[ "$atl" = "7:0:payon,7:7:prontera" ] && echo "  atlas: favoritos do mod migrados" || echo "FALHA: migração do Atlas ($atl)"
echo "  versão: $(sql "SELECT CONCAT(module,' v',version) FROM midgard_schema")"
fi
echo "== caso 5: flags, config e eventos pelos comandos de script (NPC de teste no OnInit)"
sql "INSERT INTO midgard_config (module,cfg_key,value_int,version,updated_at) VALUES ('ligado','enabled',1,1,UTC_TIMESTAMP(3)),('teste','valor',42,1,UTC_TIMESTAMP(3));"
sql "INSERT INTO ragnarok.char (char_id,account_id,name) VALUES (5,0,'Teste'); INSERT INTO midgard_metric_hour VALUES (UTC_TIMESTAMP(),0,5,'kill','mob','1002','prt_fild08',1,7,0,0),(UTC_TIMESTAMP(),0,5,'zeny','script','NPC \"x\"','prontera',0,1,0,500),(UTC_TIMESTAMP(),9,9,'kill','mob','1','outra_conta',0,99,0,0);"
sql "INSERT INTO mod_store (mod_name,scope,owner,path,kind,num) VALUES ('item-collection-ui',1,2000001,'client.c.4001','i',4);"  # álbum do selftest: faltam 6
sql "INSERT INTO midgard_album (account_id,nameid,copies,updated_at) VALUES (2000001,4001,4,UTC_TIMESTAMP());"  # Álbum nativo (#158): a Reciclagem lê daqui
cat <<'NPC' | slim exec -i "$MAPC" sh -c 'mkdir -p /rathena/npc/test && cat > /rathena/npc/test/midgard_test.txt && echo "npc: npc/test/midgard_test.txt" >> /rathena/conf/import/map_conf.txt'
-	script	MidgardTest	-1,{
OnInit:
	debugmes "MGT desligado_por_padrao=" + midgard_enabled("teste");
	debugmes "MGT ligado=" + midgard_enabled("ligado");
	debugmes "MGT padrao=" + midgard_config_int("teste","limite",7);
	debugmes "MGT valor=" + midgard_config_int("teste","valor");
	.@op$ = midgard_opid("t");
	debugmes "MGT opid=" + .@op$;
	debugmes "MGT evento=" + midgard_event("test.ok", .@op$, "{\"a\":1}");
	debugmes "MGT repetido=" + midgard_event("test.ok", .@op$, "{\"a\":2}");
	debugmes "MGT json_invalido=" + midgard_event("test.bad", midgard_opid("t"), "nao-json");
	debugmes "MGT tipo_invalido=" + midgard_event("Tipo Ruim", midgard_opid("t"));
	atcommand "@midgard set teste valor 99";
	debugmes "MGT valor_apos_set=" + midgard_config_int("teste","valor");
	atcommand "@midgard enable teste";
	atcommand "@midgard enable naoexiste";
	midgard_account_zeny 9, 5;
	atcommand "@obsui 1 get 0 t 0";
	atcommand "@obsui 2 diag 0 -10800";
	debugmes "MGT modulo_desconhecido=" + midgard_enabled("naoexiste");
	atcommand "@midgard enable observatory";
	debugmes "MGT observatory=" + midgard_enabled("observatory");
	atcommand "@midgard enable recycling";
	atcommand "@midgard enable origin";
	debugmes "MGT rand_igual=" + rand(5,5) + " rand_um=" + rand(1) + " (esperado 5 e 0)";
	atcommand "@midgard selftest";
	debugmes "MGT teste_ligado=" + midgard_enabled("teste");
	end;
// Chamado pelo selftest com o 31234 (chaves c e o, 2 em prt_fild08) no relógio das Caçadas (#1139)
OnOwnMvp:
	.@s$ = callfunc("F_CCM_State", 1);
	.@ok = compare(.@s$, ":31234:prt_fild08:1:") && compare(.@s$, ":600:0:0:co.4147");
	.@n = getarraysize($@cc_mvp);
	.@i = .@n - 1;
	.@w$ = callfunc("F_CCM_Where", .@i);
	.@h1 = callfunc("F_CCM_Hunts", 31234);
	.@h2 = callfunc("F_CCM_Hunts", 31235);
	.@h3 = callfunc("F_CCM_Hunts", 1039);
	debugmes "MGT cacadas: estado " + .@ok + " onde " + .@w$ + " sorteio " + .@h1 + .@h2 + .@h3;
	$@mgt_own = (.@ok && .@w$ == "prt_fild08:2" && .@h1 && !.@h2 && .@h3) ? 1 : 0;
	end;
// Regra dos afixos no script (épico 84)
OnAfixo:
	getitem 1101, 1;
	getitem 24792, 1;
	getinventorylist;
	.@s = -1; .@w = -1;
	for (.@i = 0; .@i < @inventorylist_count; .@i++) {
		if (@inventorylist_id[.@i] == 1101) .@s = @inventorylist_idx[.@i];
		if (@inventorylist_id[.@i] == 24792) .@w = @inventorylist_idx[.@i];
	}
	setarray .@a[0], 7, 166, 0, 0, 0; setarray .@b[0], 7, 166, 166, 0, 0; setarray .@v[0], 5, 6, 7, 0, 0; setarray .@p[0], 0, 0, 0, 0, 0;
	setarray .@z[0], 0, 0, 0, 0, 0;
	$@mgt_afx = setitemidx(.@s, 1, 0, 0, 0, 0, 0, 0, 0, .@a, .@v, .@p)
		+ 10 * !setitemidx(.@s, 1, 0, 0, 0, 0, 0, 0, 0, .@b, .@v, .@p)
		+ 100 * !setitemidx(.@w, 1, 0, 0, 0, 0, 0, 0, 0, .@a, .@v, .@p)
		+ 1000 * setitemidx(.@w, 1, 0, 0, 0, 0, 0, 0, 0, .@z, .@z, .@p)
		+ 10000 * (afixoregra(1101, 7, 166, 0, 0, 0) == 0) + 100000 * (afixoregra(1101, 7, 166, 166, 0, 0) == 2)
		+ 1000000 * (afixoregra(24792, 7, 0, 0, 0, 0) == 1 && afixoregra(24792, 0, 0, 0, 0, 0) == 0 && afixoregra(31620, 7, 0, 0, 0, 0) == 1);
	debugmes "MGT afixo script: " + $@mgt_afx + " (esperado 1111111)";
	end;
// Caçadas no personagem do selftest, que está em prt_fild08 (#1095 e #1186)
OnCacMorte:
	deletearray cc_ac$; deletearray cc_pg$; deletearray cc_as; deletearray cc_wr$; deletearray cc_ws; deletearray cc_wp$;
	cc_ac$[0] = "1/prt_fild08/0/0//d/1002:9:1/z10"; cc_pg$[0] = "0";      // no mapa dela: falha
	cc_ac$[1] = "1/gef_fild00/0/0//d/1002:9:1/z10"; cc_pg$[1] = "3";      // em outro mapa: fica
	cc_ac$[2] = "1/prt_fild08/0/0///1002:9:1/z10"; cc_pg$[2] = "0";       // sem desafio: fica
	monster "prt_fild08", 150, 150, "Campeao", 1002, 1;
	cc_ac$[3] = "1/gef_fild00/0/0//d/1002:9:1/z10/c"; cc_pg$[3] = "9"; cc_as[3] = 2;   // campeão vivo aqui: falha
	@cc_ag[3] = $@mobid[0]; @cc_am$[3] = "prt_fild08";
	cc_ac$[4] = "1/gef_fild00/0/0//d/1002:9:1/z10/c"; cc_pg$[4] = "9"; cc_as[4] = 2;   // o campeão já não existe: fica
	@cc_ag[4] = 2147000000; @cc_am$[4] = "prt_fild08";
	cc_wr$[0] = "1/prt_fild08/0/0//d/1002:9:1/z10"; cc_wp$[0] = "3"; cc_ws[0] = 1;     // semanal: nunca falha
	end;
OnCacMorteVer:
	$@mgt_cac = (cc_ac$[0] == "") + 10 * (cc_ac$[1] != "" && cc_pg$[1] == "3") + 100 * (cc_ac$[2] != "") + 1000 * (cc_ac$[3] == "" && cc_as[3] == 0)
		+ 10000 * (cc_ac$[4] != "") + 100000 * (cc_wr$[0] != "" && cc_ws[0] == 1);
	debugmes "MGT cacadas morte: " + $@mgt_cac + " (esperado 111111) em " + strcharinfo(3);
	end;
OnCacMapa:   // #1055: pay_fild10 mudado, um mapa sem ninguém e um que não está no sorteio
	.@n = getvariableofnpc(.pool, "cacadas_ctrl");
	for (.@i = 0; .@i < .@n && getvariableofnpc(.pmap$[.@i], "cacadas_ctrl") != "pay_fild10"; .@i++) freeloop(1);
	for (.@j = 0; .@j < .@n && getvariableofnpc(.pmap$[.@j], "cacadas_ctrl") != "prt_fild08"; .@j++) freeloop(1);
	freeloop(0);
	.@a$ = getvariableofnpc(.pmob$[.@i], "cacadas_ctrl");
	.@b$ = getvariableofnpc(.pmob$[.@j], "cacadas_ctrl");
	$@mgm_n = 3;
	setarray $@mgm_map$[0], "pay_fild10", "prt_fild08", "new_1-1";
	setarray $@mgm_mobs$[0], "1277:50,1080:9", "-", "1002:9";
	donpcevent "cacadas_ctrl::OnMapaMobs";
	$@mgt_cac = (getvariableofnpc(.pmob$[.@i], "cacadas_ctrl") == "1277:50") + 10 * (getvariableofnpc(.ptot[.@i], "cacadas_ctrl") == 50)
		+ 100 * (getvariableofnpc(.pmax[.@j], "cacadas_ctrl") == 0) + 1000 * (getvariableofnpc(.pool, "cacadas_ctrl") == .@n);
	debugmes "MGT cacadas mapa: " + $@mgt_cac + " (esperado 1111) " + .@i + "/" + .@j + "/" + .@n + " " + getvariableofnpc(.pmob$[.@i], "cacadas_ctrl");
	setarray $@mgm_mobs$[0], .@a$, .@b$, "-";
	donpcevent "cacadas_ctrl::OnMapaMobs";
	$@mgm_n = 0;
	end;
OnCacTudo:
	deletearray cc_ac$; deletearray cc_pg$; deletearray cc_as; deletearray cc_wr$; deletearray cc_ws; deletearray cc_wp$;
	cc_ac$[0] = "1/prt_fild08/0/0//d/1002:9:1/z100"; cc_pg$[0] = "9";                  // pronta
	cc_ac$[1] = "1/prt_fild08/0/0///1002:9:1/z1000"; cc_pg$[1] = "8";                  // falta abate
	cc_ac$[2] = "1/prt_fild08/0/1///1002:9:1/z1000"; cc_pg$[2] = "9";                  // passou do nível
	cc_ac$[3] = "2/prt_fild08/0/0///5/z20,i501x2"; cc_pg$[3] = "5";                    // pronta, com item
	cc_ac$[4] = "1/prt_fild08/0/0///1002:9:1/z1000,i501x30000"; cc_pg$[4] = "9";       // não cabe
	cc_ac$[5] = "1/prt_fild08/0/0///1002:9:1/z1000/c"; cc_pg$[5] = "9"; cc_as[5] = 0;  // falta o campeão
	cc_ac$[6] = "1/prt_fild08/0/0///1002:9:1/z3/c"; cc_pg$[6] = "9"; cc_as[6] = 3;     // campeão derrotado
	cc_wr$[0] = "1/prt_fild08/0/0///1002:9:1/z4000"; cc_wp$[0] = "9"; cc_ws[0] = 3;    // semanal pronta
	cc_wr$[1] = "1/prt_fild08/0/0///1002:9:1/z1000"; cc_wp$[1] = "2"; cc_ws[1] = 1;    // semanal em andamento
	cc_wr$[5] = "1/prt_fild08/0/0///1002:9:1/z50000/m1039:2"; cc_wp$[5] = "9"; cc_ws[5] = 1;   // semanal de MVP: 2 pedras
	@mgt_z = Zeny; @mgt_i = countitem(501); @mgt_d = cc_done; @mgt_p = #ccs_1039;
	end;
OnCacExp:
	deletearray cc_ac$; deletearray cc_pg$; deletearray cc_as; deletearray cc_wr$; deletearray cc_ws; deletearray cc_wp$;
	cc_ac$[0] = "1/prt_fild08/0/0///1002:9:1/b1000,j200"; cc_pg$[0] = "9";
	cc_ac$[1] = "1/prt_fild08/0/0///1002:9:1/b100,s" + SC_EXPBOOST + ":1800:50:EXP +50%"; cc_pg$[1] = "9";   // dá o bônus: vai primeiro
	@mgt_b = @mg_xpb; @mgt_j = @mg_xpj;
	end;
OnCacExpMorto:
	$@mgt_cac = (cc_ac$[0] != "" && cc_ac$[1] != "") + 10 * (@mg_xpb == @mgt_b && @mg_xpj == @mgt_j);
	debugmes "MGT cacadas morto: " + $@mgt_cac + " (esperado 11) hp " + Hp;
	end;
OnCacExpVer:
	.@r = getbattleflag("quest_exp_rate");
	$@mgt_cac = (@mg_xpb - @mgt_b == (100 + 1500) * .@r / 100) + 10 * (@mg_xpj - @mgt_j == 300 * .@r / 100) + 100 * (cc_ac$[0] == "" && cc_ac$[1] == "");
	debugmes "MGT cacadas EXP: " + $@mgt_cac + " (esperado 111) base +" + (@mg_xpb - @mgt_b) + " classe +" + (@mg_xpj - @mgt_j) + " taxa " + .@r;
	end;
OnCacExpGrande:   // #1389: EXP gravada acima de 32 bits (a semanal passa também de 2^32) não pode virar negativa nem ser cortada
	// Medida na classe: na base o personagem de teste está no nível máximo e para no teto (99.999.999).
	deletearray cc_ac$; deletearray cc_pg$; deletearray cc_as; deletearray cc_wr$; deletearray cc_ws; deletearray cc_wp$;
	cc_ac$[0] = "1/prt_fild08/0/0///1002:9:1/b2578822000,j2727409725"; cc_pg$[0] = "9";
	cc_wr$[0] = "1/prt_fild08/0/0///1002:9:1/b2147483648,j13637048625"; cc_wp$[0] = "9"; cc_ws[0] = 3;
	@mgt_n = @mg_xpn; @mgt_b = @mg_xpb; @mgt_j = @mg_xpj;
	end;
OnCacExpGrandeVer:
	$@mgt_cac = (@mg_xpn - @mgt_n == 2) + 10 * (cc_ac$[0] == "") + 100 * (cc_ws[0] == 4)
		+ 1000 * (@mg_xpb > @mgt_b) + 10000 * (@mg_xpj - @mgt_j == 2727409725 + 13637048625);
	debugmes "MGT cacadas EXP grande: " + $@mgt_cac + " (esperado 11111) entregas +" + (@mg_xpn - @mgt_n) + " base +" + (@mg_xpb - @mgt_b) + " classe +" + (@mg_xpj - @mgt_j);
	end;
OnCacTudoVer:
	$@mgt_cac = (Zeny - @mgt_z == 100 + 20 + 3 + 4000 + 50000) + 10 * (countitem(501) - @mgt_i == 2) + 100 * (cc_done - @mgt_d == 5)
		+ 1000 * (cc_ac$[0] == "" && cc_ac$[3] == "" && cc_ac$[6] == "") + 10000 * (cc_ac$[1] != "" && cc_ac$[2] != "" && cc_ac$[4] != "" && cc_ac$[5] != "")
		+ 100000 * (cc_ws[0] == 4 && cc_ws[5] == 4) + 1000000 * (cc_ws[1] == 1) + 10000000 * (#ccs_1039 - @mgt_p == 2);
	debugmes "MGT cacadas coletar: " + $@mgt_cac + " (esperado 11111111) zeny +" + (Zeny - @mgt_z) + " pocoes +" + (countitem(501) - @mgt_i) + " feitas +" + (cc_done - @mgt_d);
	end;
}
NPC
# Taxas do servidor do jogo, para as listas de drop saírem iguais.
grep -E "^item_rate" "$DATA/state/conf/battle_conf.txt" | tr -d '\015' | slim exec -i "$MAPC" sh -c 'cat >> /rathena/conf/import/battle_conf.txt'
# Cash Shop com um item, para a regra de caixas da reciclagem (selftest.cpp).
cat <<'YML' | slim exec -i "$MAPC" sh -c 'cat > /rathena/db/import/item_cash.yml'
Header:
  Type: ITEM_CASH_DB
  Version: 1
Body:
  - Tab: New
    Items:
      - Item: Old_Blue_Box
        Price: 100
YML
# NPC do teste in-game (test-item-npc.txt): aqui só valida sintaxe e carga.
slim exec -i "$MAPC" sh -c 'cat > /rathena/npc/test/midgard_item.txt && echo "npc: npc/test/midgard_item.txt" >> /rathena/conf/import/map_conf.txt' < "$HERE/test-item-npc.txt"
# Afixos do affix-forge (#942): o NPC do mod instalado, com as configurações padrão dele.
AFX="$DATA/state/mods/affix-forge/npc/affix_drops.txt"
[ -f "$AFX" ] || echo "FALHA: sem o mod affix-forge em $AFX"
{ printf 'function\tscript\tF_ModSetting\t{\n\treturn getarg(2, 0);\n}\n'; cat "$AFX"; } \
  | slim exec -i "$MAPC" sh -c 'cat > /rathena/npc/test/affix_drops.txt && echo "npc: npc/test/affix_drops.txt" >> /rathena/conf/import/map_conf.txt'
# Caçadas (#1139): os NPCs do repositório, para o relógio dos MVPs criados no editor.
for n in cacadas_pool cacadas_mvp_table cacadas_mvp cacadas; do
  # a resposta à janela vai também para o log ("MGT resp"), para conferir o formato
  sed 's/^S_Reply:\r\{0,1\}$/S_Reply:\n\tif (compare(getarg(1), "@")) debugmes "MGT resp " + getarg(0) + " " + getarg(1);/' "$HERE/../../patches/cacadas/server/npc/$n.txt" \
    | slim exec -i "$MAPC" sh -c "cat > /rathena/npc/test/$n.txt && echo 'npc: npc/test/$n.txt' >> /rathena/conf/import/map_conf.txt"
done
# MGT_MIGRA=arquivo: conversas trazidas dos NPCs do jogo (tools/npcs/migrar.mjs --textos), que o selftest manda compilar uma a uma (#1514).
[ -n "${MGT_MIGRA:-}" ] && slim exec -i "$MAPC" sh -c "cat > /rathena/npc/test/migrados.txt" < "$MGT_MIGRA"
# MGT_NPCS="arquivo1:arquivo2": NPCs de mods alterados, só para conferir a sintaxe.
IFS=: read -ra extra <<< "${MGT_NPCS:-}"
for f in "${extra[@]}"; do
  n="mgtx_$(basename "$f")"
  slim exec -i "$MAPC" sh -c "cat > /rathena/npc/test/$n && echo 'npc: npc/test/$n' >> /rathena/conf/import/map_conf.txt" < "$f"
done
# MGT_FICHA=arquivo.sql: personagens de verdade e a tabela lab_var, para MGT_LAB=ficha (laboratorio_ficha, no selftest)
[ -n "${MGT_FICHA:-}" ] && { slim exec -i "$DBC" mariadb --defaults-file=/tmp/v.cnf --default-character-set=utf8mb4 ragnarok < "$MGT_FICHA" || { echo "FALHA: a ficha nao entrou"; exit 1; }; }
# MGT_LUTAS="90008,91005": só estas lutas das dungeons próprias; o resto do autoteste roda igual
# MGT_ABISMO="1,6,10": em que níveis do Abismo o Auto Caça joga as dungeons (sem ela, só o VI); MGT_ARCANO="1,8": com estes Arcanos (1 a 18)
# MGT_LAB="91005.0,91005.4": só o laboratório das Provações (a classe e o Auto Caça de verdade), com o relógio adiantado do relogio.c
PRE=""
if [ -n "${MGT_LAB:-}" ]; then
  slim exec -i midgard-build sh -c 'cat > /tmp/relogio$0.c && gcc -shared -fPIC -O2 -o /tmp/relogio$0.so /tmp/relogio$0.c' "${MGT_SUFIXO:-}" < "$HERE/relogio.c"
  SO=$(mktemp)
  for _ in 1 2 3 4 5; do slim exec midgard-build cat "/tmp/relogio${MGT_SUFIXO:-}.so" > "$SO"; [ "$(stat -c %s "$SO")" -gt 8000 ] && break; sleep 1; done   # o exec às vezes volta vazio
  for _ in 1 2 3 4 5; do slim exec -i "$MAPC" sh -c 'cat > /tmp/relogio.so' < "$SO"; slim exec "$MAPC" sh -c 'test $(stat -c %s /tmp/relogio.so) -gt 8000' && break; sleep 1; done
  rm -f "$SO"
  PRE="LD_PRELOAD=/tmp/relogio.so MGT_LAB='$MGT_LAB'"
fi
slim exec "$MAPC" sh -c "cd /rathena && MGT_LUTAS='${MGT_LUTAS:-}' MGT_ABISMO='${MGT_ABISMO:-}' MGT_ARCANO='${MGT_ARCANO:-}' $PRE timeout 600 ./map-server-midgard --run-once > /tmp/map.log 2>&1; echo \"rc=\$?\"" | tail -1
# O log inteiro vem para o PC e tudo é lido da cópia: o exec às vezes volta vazio, e vazio passava por "sem erros" (#1282).
LOG="$(mktemp)"; RAW="$(mktemp)"
pull /tmp/map.log "$RAW" && sed 's/\x1b\[[0-9;]*m//g' "$RAW" > "$LOG"; rm -f "$RAW"
[ "$(grep -c MGT "$LOG")" -gt 100 ] || echo "FALHA: o log do caso 5 veio sem as checagens do selftest"
cac=$(grep -A8 -E 'script error on.*npc/test/cacadas|cacadas_(ctrl|mvp).*rror|Source.*cacadas_|script:.*rror' "$LOG" | head -40)
[ -z "$cac" ] && echo "  Caçadas: NPCs sem erro" || echo "FALHA: erro de script nas Caçadas: $cac"
out="$(grep -aE 'MGT|kafralote|kafraui|Midgard|MidgardTest|midgard_|CRASH_FRAME' "$LOG" | grep -v '^Midgard ui: ok|{"map"' | cut -c1-9000)"
printf '%s\n' "$out" | sed 's/^/  [5] /'
# Sem corte: com o antigo `head -4000`, o fim do autoteste (as últimas Provações) sumia do relatório, com falha ou não (30/12).
echo "  checagens do caso 5: $(printf '%s\n' "$out" | grep -c ': OK$') certas, $(printf '%s\n' "$out" | grep -c ': FALHA') com falha"
bad=$(grep -B2 -A4 -E 'midgard_item.txt|MidgardItemTest' "$LOG" | grep -vE 'MGT' | head -15)
if [ -n "$bad" ]; then echo "  NPC de item com aviso/erro:"; echo "$bad" | sed 's/^/    /'; else echo "  NPC de item carregou sem erros"; fi
[ ${#extra[@]} -gt 0 ] && echo "  NPCs de mods com erro: $(grep -A8 -E 'script error on.*mgtx_|npc/test/mgtx_.*(not found|rror)' "$LOG" | head -40)"
rm -f "$LOG"
echo "  eventos test.*:$(sql "SELECT GROUP_CONCAT(CONCAT(event_type,'|',source,'|',char_id,'|',payload) SEPARATOR ' ; ') FROM midgard_event WHERE event_type LIKE 'test.%'")"
echo "  config teste: $(sql "SELECT GROUP_CONCAT(CONCAT(cfg_key,'=',value_int,' v',version,' por ',updated_by) SEPARATOR ' ; ') FROM midgard_config WHERE module='teste'")"
echo "  histórico: $(sql "SELECT GROUP_CONCAT(CONCAT(id,':',module,'.',cfg_key,'=',value_int,' v',version) ORDER BY id SEPARATOR ' ; ') FROM midgard_config_history")"
echo "  created_at UTC (diferença p/ UTC_TIMESTAMP em s): $(sql "SELECT TIMESTAMPDIFF(SECOND, MAX(created_at), UTC_TIMESTAMP()) FROM midgard_event WHERE event_type='test.ok'")"
echo "  lotes reciclados (esperado 2): $(sql "SELECT COUNT(*), LEFT(GROUP_CONCAT(payload SEPARATOR ' ; '),700) FROM midgard_event WHERE event_type='recycling.batch'")"
[ "$(sql "SELECT COALESCE(MAX(claimed),0) FROM midgard_arsenal WHERE account_id=2000001 AND nameid=1202")" = 1 ] || echo "FALHA: recompensa do arsenal não marcada"
[ "$(sql "SELECT COALESCE(MAX(claimed),0) FROM midgard_legacy WHERE account_id=2000001 AND path=8")" = 4 ] || echo "FALHA: recompensa do legado não marcada"
[ "$(sql "SELECT COUNT(*) FROM midgard_box WHERE account_id=2000001 AND name='Kit Mago' AND items LIKE '0,501,1,%'")" = 1 ] && echo "  caixa: recuperada gravada no banco" || echo "FALHA: caixa recuperada não gravada"
claimed=$(sql "SELECT COALESCE(MAX(claimed),0) FROM midgard_bestiary WHERE account_id=2000001 AND mob_id=1002"); [ "$claimed" = 1 ] && echo "  bestiário: recompensa marcada no banco" || echo "FALHA: recompensa do bestiário não marcada ($claimed)"
echo "== fim"
