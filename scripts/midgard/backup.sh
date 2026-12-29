#!/usr/bin/env bash
# Midgard — backup e verificação de restauração (M0-01, backlog #14).
#
#   backup.sh snapshot [--with-image]   cópia a quente, sem parar o jogo
#   backup.sh daily                     um backup verificado por dia em backup/ (na pasta do jogo) ou backup/auto/, guarda os 7 últimos
#                                       (tarefa agendada "Ragnarok Offline Backup", de hora em hora)
#   backup.sh verify <pasta>            restaura o dump num MariaDB descartável e compara contagens
#   backup.sh full <arquivo.tar.gz> --authorized
#                                       backup oficial do app (banco das duas eras + settings + mods);
#                                       PARA os serviços do jogo durante o dump: só com autorização.
#
# Saída: ro-source/backup/midgard-<timestamp>/ (fora do git).
# Rodar no Git Bash com a VM do app ligada. Nada aqui escreve no banco do jogo.
#
# Limites do snapshot a quente (ver docs/midgard/INVESTIGATIONS.md, INV-02/INV-08):
#  - usa o login somente leitura dos mods (ragnarok_mods), que só enxerga as tabelas existentes
#    quando o app subiu. `login` e `mod_store` (saldo do Mercado, banco de afixos, álbum), que ele
#    não lê, vêm pelo `ragnarok-stack sql` em db-private.sql.gz (dump_private_tables.py);
#  - 83 das 90 tabelas do rAthena são MyISAM: --single-transaction não as congela. Faça o
#    snapshot com o personagem parado ou deslogado;
#  - o que o map/char-server ainda não salvou da memória não entra.
#  Para restaurar produção, prefira o `full` (consistente). O snapshot serve de rede de
#  segurança e de cópia para testes.
set -euo pipefail

# Dois lugares (#1678): na pasta do jogo, <raiz>/launcher/ferramentas (dados em <raiz>/dados, backups em <raiz>/backup), ou no
# projeto, com os dados em RAGNAROK_OFFLINE_HOME ou na pasta do jogo.
HERE="$(cd "$(dirname "$0")" && pwd)"
if [ -d "$HERE/../../dados" ]; then
  RAIZ="$(cd "$HERE/../.." && pwd)"
  APPDATA_DIR="$RAIZ/dados"
  BACKUPS="$RAIZ/backup"
  AUTO_DIR="$BACKUPS"
else
  APPDATA_DIR="$(cygpath -u "${RAGNAROK_OFFLINE_HOME:-${RAGNAROK_RAIZ:-J:/Games/Ragnarok}/dados}")"
  BACKUPS="$(cd "$HERE/../../.." && pwd)/backup"
  AUTO_DIR="$BACKUPS/auto"
fi
DOCKER="$APPDATA_DIR/runtime/bin/docker-slim.exe"
STACK="$APPDATA_DIR/runtime/bin/ragnarok-stack.exe"
DB_IMAGE="ragnarokmac/mariadb:11.4"
export MSYS_NO_PATHCONV=1
export RAGNAROKMAC_STATE="$(cygpath -w "$APPDATA_DIR/state")"
export DOCKER_HOST="tcp://127.0.0.1:$(cat "$APPDATA_DIR/nebula/run/docker.sock" 2>/dev/null || echo 0)"

COUNT_SQL="SELECT 'char',COUNT(*),COALESCE(SUM(zeny),0),COALESCE(SUM(uniqueitem_counter),0) FROM \`char\`;
SELECT 'inventory',COUNT(*),COALESCE(SUM(amount),0),COALESCE(SUM(unique_id<>0),0) FROM inventory;
SELECT 'storage',COUNT(*),COALESCE(SUM(amount),0),COALESCE(SUM(unique_id<>0),0) FROM storage;
SELECT 'cart_inventory',COUNT(*),COALESCE(SUM(amount),0),0 FROM cart_inventory;
SELECT 'acc_reg_num',COUNT(*),0,0 FROM acc_reg_num;
SELECT 'char_reg_num',COUNT(*),0,0 FROM char_reg_num;"

# Só histórico, nenhum item ou personagem. A mesma lista do launcher (maint.py, LOG_TABLES).
LOG_TABLES="atcommandlog branchlog cashlog chatlog feedinglog loginlog mvplog npclog picklog zenylog charlog interlog"

die() { echo "erro: $*" >&2; exit 1; }

READER_PW=""
load_reader_pw() { # lida uma vez; vazia => o cliente cai num erro de TLS enganoso, então aborta
  # Fonte: o app grava a senha em state/private/mod-reader/<era>.secret
  # (stack/src/service_credentials.rs). O `exec` no container falha de vez em quando.
  local secret="$APPDATA_DIR/state/private/mod-reader/renewal.secret"
  [ -f "$secret" ] || secret="$(ls "$APPDATA_DIR"/state/private/mod-reader/*.secret 2>/dev/null | head -1)"
  [ -n "$secret" ] && READER_PW="$(tr -d '\r\n' < "$secret")"
  [ -n "$READER_PW" ] || \
    READER_PW="$("$DOCKER" exec ragnarok-map sh -c "grep '^map_query_server_pw' /rathena/conf/import/inter_conf.txt | cut -d' ' -f2" | tr -d '\r\n')"
  [ -n "$READER_PW" ] || die "não consegui ler a senha do login somente leitura"
}
reader_pw() { printf '%s' "$READER_PW"; }

live_sql() { # $1 = consulta; usa o login somente leitura, senha só em variável de ambiente
  "$DOCKER" run --rm --network ragnarokmac -e MYSQL_PWD="$(reader_pw)" --entrypoint mariadb "$DB_IMAGE" \
    -h ragnarok-db -u ragnarok_mods -N ragnarok -e "$1"
}

sha() { sha256sum "$1" | cut -d' ' -f1; }

cmd_snapshot() {
  local with_image=0
  [ "${1:-}" = "--with-image" ] && with_image=1
  "$DOCKER" ps --format '{{.Names}}' | grep -q ragnarok-db || die "o banco do app não está rodando"
  load_reader_pw
  local ts dir
  ts="$(date +%Y%m%d-%H%M%S)"
  dir="${SNAPSHOT_DIR:-$BACKUPS/midgard-$ts}"
  mkdir -p "$dir"
  echo "snapshot em $dir"

  live_sql "$COUNT_SQL" > "$dir/counts-before.tsv"
  # Tabela de histórico corrompida não derruba a cópia do resto (#772): ela entra só com a estrutura.
  # Tabela do jogo corrompida continua sendo falha.
  local skip=() skipped="" broken
  until "$DOCKER" run --rm --network ragnarokmac -e MYSQL_PWD="$(reader_pw)" --entrypoint mariadb-dump "$DB_IMAGE" \
    -h ragnarok-db -u ragnarok_mods --single-transaction --skip-lock-tables --no-tablespaces \
    --skip-triggers ${skip[@]+"${skip[@]}"} --databases ragnarok > "$dir/db-hot.sql" 2> "$dir/db-hot.err"; do
    broken="$(sed -nE "s/.*Table '(\.\/[a-z_]+\/)?([a-z_0-9]+)' is marked as crashed.*/\2/p" "$dir/db-hot.err" | head -1)"
    case " $LOG_TABLES " in *" ${broken:-?} "*) ;; *) die "mariadb-dump falhou (ver $dir/db-hot.err)" ;; esac
    case " $skipped " in *" $broken "*) die "mariadb-dump falhou (ver $dir/db-hot.err)" ;; esac
    skipped="$skipped $broken"
    skip+=("--ignore-table-data=ragnarok.$broken")
    # O launcher lê esta linha (maint.py, daily_backup) e oferece Reparar tabela.
    echo "aviso: Table '$broken' is marked as crashed: backup sem os registros dela"
  done
  tail -1 "$dir/db-hot.sql" | grep -q "Dump completed" || die "dump incompleto"
  live_sql "$COUNT_SQL" > "$dir/counts-after.tsv"
  py -3 -X utf8 "$(cygpath -w "$HERE/dump_private_tables.py")" \
    "$(cygpath -w "$STACK")" "$(cygpath -w "$dir/db-private.sql.gz")" | tr -d '\r' > "$dir/counts-private.tsv" \
    || die "não consegui copiar login e mod_store"
  gzip -9 "$dir/db-hot.sql"

  # Estado do app que não está no banco. modbuild/ e conf/ são regenerados a cada start.
  # client-configs: cópias das configurações do client (#282); só existe depois da primeira cópia.
  local configs=""
  [ -d "$APPDATA_DIR/state/client-configs" ] && configs="client-configs"
  # item-editor: originais enviados pelo editor de itens no jogo (#927); os arquivos do jogo se refazem a partir deles.
  [ -d "$APPDATA_DIR/state/item-editor" ] && configs="$configs item-editor"
  ( cd "$APPDATA_DIR/state" && tar -czf "$dir/state.tar.gz" \
      mods mod-settings.json settings.json image-bundle.id modmaps.txt $configs 2>/dev/null ) \
    || die "falha ao empacotar state/"
  if [ "$with_image" = 1 ]; then
    cp "$APPDATA_DIR/runtime/dist/images.tar.gz" "$dir/images.tar.gz"
  fi

  {
    echo "midgard snapshot $ts"
    echo "tipo: quente (sem parar o jogo); ver cabeçalho de backup.sh para limites"
    if cmp -s "$dir/counts-before.tsv" "$dir/counts-after.tsv"; then
      echo "estabilidade: contagens iguais antes e depois do dump"
    else
      echo "estabilidade: o jogo gravou durante o dump (contagens antes != depois)"
    fi
    [ -z "$skipped" ] || echo "aviso: histórico corrompido, só a estrutura na cópia:$skipped"
    echo "app: $(git -C "$(cygpath -w "$HERE")" rev-parse --short HEAD 2>/dev/null || cat "$APPDATA_DIR/runtime/VERSION" 2>/dev/null || echo '?')"
    echo "image-bundle.id: $(cat "$APPDATA_DIR/state/image-bundle.id" 2>/dev/null || echo '?')"
    for f in "$dir"/*.gz; do echo "sha256 $(basename "$f") $(sha "$f")"; done
  } > "$dir/MANIFEST.txt"
  rm -f "$dir/db-hot.err"
  du -sh "$dir"
  echo "ok: rode '$0 verify $dir' para testar a restauração"
}

cmd_verify() {
  local dir="${1:-}"
  [ -f "$dir/db-hot.sql.gz" ] || die "pasta sem db-hot.sql.gz: $dir"
  # Pegadinhas do docker-slim (2026-12-06): `run -i` NÃO repassa stdin (trava); `exec -i` repassa.
  # O cliente mariadb dá segfault no exec pelo socket/defaults; com --defaults-file e TCP funciona.
  # `rm -f <nome>` no docker-slim só mata o container (fica "Exited 137"); remova pelo ID,
  # com -v para levar junto o volume anônimo do /var/lib/mysql.
  VERIFY_CTR=""
  local ctr pw
  pw="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  cleanup() { [ -z "$VERIFY_CTR" ] || "$DOCKER" rm -f -v "$VERIFY_CTR" >/dev/null 2>&1 || true; }
  trap cleanup EXIT
  VERIFY_CTR="$("$DOCKER" run -d -e MARIADB_PASSWORD="$pw" -e MARIADB_ROOT_PASSWORD="$pw" "$DB_IMAGE" | tr -d '\r\n')"
  [ -n "$VERIFY_CTR" ] || die "não consegui criar o banco descartável"
  ctr="$VERIFY_CTR"
  printf '[client]\nhost=127.0.0.1\nuser=ragnarok\npassword=%s\n' "$pw" \
    | "$DOCKER" exec -i "$ctr" sh -c 'umask 077; cat > /tmp/v.cnf'
  local client=("$DOCKER" exec -i "$ctr" mariadb --defaults-file=/tmp/v.cnf)
  "$DOCKER" exec "$ctr" sh -c \
    "for i in \$(seq 1 90); do mariadb --defaults-file=/tmp/v.cnf -e 'select 1' ragnarok >/dev/null 2>&1 && exit 0; sleep 1; done; exit 1" \
    || die "banco descartável não subiu"
  echo "restaurando $(basename "$dir") no banco descartável..."
  gzip -dc "$dir/db-hot.sql.gz" | "${client[@]}" ragnarok || die "restauração falhou"
  printf '%s\n' "$COUNT_SQL" | "${client[@]}" -N ragnarok > "$dir/counts-restored.tsv"
  if [ -f "$dir/db-private.sql.gz" ]; then
    gzip -dc "$dir/db-private.sql.gz" | "${client[@]}" ragnarok || die "restauração de login e mod_store falhou"
    printf "SELECT 'mod_store',COUNT(*) FROM mod_store; SELECT 'login',COUNT(*) FROM login;" | "${client[@]}" -N ragnarok \
      | cmp -s - "$dir/counts-private.tsv" || die "login e mod_store restaurados não batem com a cópia"
  else
    echo "aviso: cópia antiga, sem login e mod_store"
  fi
  # Cada linha restaurada tem de bater com a contagem de antes OU de depois do dump
  # (com o jogo ativo, o dump fica entre as duas).
  local bad=0 line key
  while IFS= read -r line; do
    key="${line%%$'\t'*}"
    if ! grep -qxF "$line" "$dir/counts-before.tsv" && ! grep -qxF "$line" "$dir/counts-after.tsv"; then
      echo "divergência em $key: restaurado [$line]"
      grep "^$key"$'\t' "$dir/counts-before.tsv" | sed 's/^/  antes:  /'
      grep "^$key"$'\t' "$dir/counts-after.tsv" | sed 's/^/  depois: /'
      bad=1
    fi
  done < "$dir/counts-restored.tsv"
  [ "$(wc -l < "$dir/counts-restored.tsv")" -eq "$(wc -l < "$dir/counts-before.tsv")" ] || bad=1
  if [ "$bad" = 0 ]; then
    echo "ok: restauração verificada em banco descartável ($(date '+%F %T'))" | tee -a "$dir/MANIFEST.txt"
  else
    echo "FALHA: contagens restauradas fora do intervalo antes/depois" | tee -a "$dir/MANIFEST.txt"
    return 1
  fi
}

# Sai com 0 (feito ou nada a fazer), 1 (falhou) ou 3 (falhou e o último backup bom tem mais de 3 dias).
cmd_daily() {
  local old try dir free stamp
  AUTO="$AUTO_DIR"
  mkdir -p "$AUTO"
  exec >> "$AUTO/backup.log" 2>&1
  "$DOCKER" ps --format '{{.Names}}' 2>/dev/null | grep -q ragnarok-map || exit 0   # jogo fechado
  # já fez há menos de 20 h
  # BACKUP_FORCE=1: botão "Fazer backup agora" do launcher (ro-source/launcher), mesmo com backup recente.
  if [ -z "${BACKUP_FORCE:-}" ] && [ -n "$(find "$AUTO" -maxdepth 1 -type d -name 'ok-*' -mmin -1200 | head -1)" ]; then exit 0; fi
  if ! mkdir "$AUTO/.lock" 2>/dev/null; then
    [ -n "$(find "$AUTO/.lock" -maxdepth 0 -mmin +60)" ] || exit 0   # outra execução em andamento
  fi
  trap 'rmdir "$AUTO/.lock" 2>/dev/null || true' EXIT
  echo "== $(date '+%F %T')"
  rm -rf "$AUTO"/tmp-*
  free="$(df -Pk "$AUTO" | awk 'NR==2{print int($(NF-2)/1048576)}')"
  if [ "$free" -lt 2 ]; then
    echo "FALHA: só $free GB livres no disco"
  else
    # Com o jogo gravando, a conferência pode não bater: tenta até 3 vezes.
    for try in 1 2 3; do
      stamp="$(date +%Y%m%d-%H%M%S)"
      dir="$AUTO/tmp-$stamp"
      if SNAPSHOT_DIR="$dir" bash "$0" snapshot && bash "$0" verify "$dir"; then
        mv "$dir" "$AUTO/ok-$stamp"
        touch "$AUTO/ok-$stamp"
        ls -d "$AUTO"/ok-* | sort -r | tail -n +8 | while IFS= read -r old; do
          echo "removendo $(basename "$old")"
          rm -rf "$old"
        done
        echo "ok: backup do dia pronto"
        exit 0
      fi
      # O erro do dump vai para o log antes de a pasta sumir (o launcher mostra em "Ver erro").
      [ -s "$dir/db-hot.err" ] && head -5 "$dir/db-hot.err" | sed 's/^/  > /'
      echo "tentativa $try falhou"
      rm -rf "$dir"
    done
  fi
  if [ -n "$(find "$AUTO" -maxdepth 1 -type d -name 'ok-*' -mmin -4320 | head -1)" ]; then exit 1; fi
  exit 3
}

cmd_full() {
  local dest="${1:-}"
  [ -n "$dest" ] || die "informe o arquivo de destino"
  [ "${2:-}" = "--authorized" ] || die "o backup oficial para os serviços do jogo; rode com --authorized só após o usuário autorizar"
  "$STACK" backup --full "$(cygpath -w "$dest")"
}

case "${1:-}" in
  snapshot) shift; cmd_snapshot "$@" ;;
  daily) cmd_daily ;;
  verify) shift; cmd_verify "$@" ;;
  full) shift; cmd_full "$@" ;;
  *) sed -n '2,10p' "$0"; exit 2 ;;
esac
