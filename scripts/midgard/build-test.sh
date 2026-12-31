#!/usr/bin/env bash
# Build de teste do map-server com o Midgard, num container próprio (não usa o rabuild).
#   build-test.sh [--full]   copia o vendor/rathena para backup/midgard-buildsrc, aplica o Midgard
#                            e compila no container midgard-build (não instala nada no jogo).
# Depois: test-schema.sh (testa as migrações com map-server --run-once em banco descartável).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; APP="$(cd "$HERE/../.." && pwd)"
S="$(cd "$APP/.." && pwd)/backup/midgard-buildsrc"
mkdir -p "$S"
echo "== copiando vendor/rathena e aplicando o Midgard em $S"
rm -rf "$S/rathena"
(cd "$APP/vendor" && tar --exclude=.git -cf - rathena) | tar -xf - -C "$S"
python "$(cygpath -w "$APP/scripts/apply-autocaca.py")" "$(cygpath -w "$APP")" "$(cygpath -w "$S/rathena")"
python "$(cygpath -w "$APP/scripts/apply-midgard.py")" "$(cygpath -w "$APP")" "$(cygpath -w "$S/rathena")"
python "$(cygpath -w "$APP/scripts/apply-inventario.py")" "$(cygpath -w "$APP")" "$(cygpath -w "$S/rathena")"   # o @vendaui entra no atcommand.inc
cp "$HERE/selftest.cpp" "$S/rathena/src/map/midgard/selftest.cpp"   # só no teste
DATA="/j/Games/Ragnarok/dados"
export DOCKER_HOST="tcp://127.0.0.1:$(cat "$DATA/nebula/run/docker.sock")"
slim() { MSYS_NO_PATHCONV=1 "$DATA/runtime/bin/docker-slim.exe" "$@"; }
FLAGS='CXXFLAGS="-g -O2 -fno-omit-frame-pointer -fno-optimize-sibling-calls" CPPFLAGS="-DRAGNAROK_CRASH_TRACE -DINVENTORY_EXPANSION_SIZE=500" LIBS="-lunwind" LDFLAGS="-Wl,--build-id=sha1 -rdynamic"'

# Depois de reiniciar o app/VM o container fica parado: religa (o /src e o toolchain ficam).
if ! slim exec midgard-build true >/dev/null 2>&1 && slim start midgard-build >/dev/null 2>&1     && slim exec midgard-build true >/dev/null 2>&1; then
  echo "== midgard-build religado"
fi
if ! slim exec midgard-build true >/dev/null 2>&1; then
  echo "== criando midgard-build"
  slim run -d --name midgard-build -u root ragnarokmac/rathena:20221005 sleep 604800 >/dev/null
  slim exec midgard-build sh -c 'apk add --no-cache bash git make cmake gcc g++ zlib-dev mariadb-dev linux-headers "libunwind-dev~1.8.1" binutils >/tmp/apk.log 2>&1; command -v g++ >/dev/null'
fi
if [ "${1:-}" = "--full" ] || ! slim exec midgard-build test -f /src/rathena/config.status >/dev/null 2>&1; then
  echo "== enviando source inteiro + configure"
  (cd "$S" && tar -czf - rathena) | slim exec -i midgard-build sh -c 'rm -rf /src/rathena && mkdir -p /src && tar -xz -C /src'
  slim exec midgard-build bash -c "exec </dev/null; cd /src/rathena && export $FLAGS && ./configure --enable-packetver=20221005 >/tmp/configure.log 2>&1" \
    || { slim exec midgard-build tail -20 /tmp/configure.log; exit 1; }
else
  echo "== enviando só o Midgard e o map.cpp"
  # Só troca o arquivo cujo conteúdo mudou: o make não recompila o resto.
  (cd "$S" && tar -cf - rathena/src/map/midgard rathena/src/map/map.cpp rathena/src/map/script.cpp rathena/src/map/itemdb.cpp rathena/src/map/itemdb.hpp rathena/src/map/status.cpp rathena/src/map/pc.cpp rathena/src/map/party.cpp rathena/src/map/skill.cpp rathena/src/map/battle.cpp rathena/src/map/quest.cpp rathena/src/map/mob.cpp rathena/src/map/npc.cpp rathena/src/map/unit.cpp rathena/src/map/log.cpp rathena/src/map/atcommand.cpp rathena/src/map/clif.cpp rathena/src/map/chrif.cpp rathena/src/map/clif_packetdb.hpp rathena/src/map/intif.cpp rathena/src/map/storage.cpp rathena/src/map/mod_store.cpp rathena/src/map/autocaca rathena/src/map/inventario rathena/src/custom rathena/sql-files/midgard) | slim exec -i midgard-build sh -c 'mkdir -p /tmp/in && rm -rf /tmp/in/rathena && tar -x -C /tmp/in && cd /tmp/in && find rathena -type f | while read -r f; do cmp -s "$f" "/src/$f" || { mkdir -p "/src/$(dirname "$f")" && cp "$f" "/src/$f"; }; done'
fi
echo "== make map ($(date +%T))"
slim exec midgard-build sh -c 'rm -f /tmp/make.rc'
slim exec midgard-build bash -c "exec </dev/null; cd /src/rathena && export $FLAGS && nohup bash -c 'make -j2 map >/tmp/make.log 2>&1; echo \$? >/tmp/make.rc' >/dev/null 2>&1 &"
RC=""
while [ -z "$RC" ]; do
  sleep 15
  RC=$(slim exec midgard-build sh -c 'cat /tmp/make.rc 2>/dev/null' || { echo "VM não respondeu" >&2; exit 1; })
done
echo "== make terminou rc=$RC ($(date +%T))"
slim exec midgard-build sh -c 'grep -nE "midgard" /tmp/make.log | grep -iE "warning|error" | head -30' || true
if [ "$RC" != "0" ]; then
  slim exec midgard-build sh -c 'grep -E "error" /tmp/make.log | grep -v "error.cpp" | head -40'
  exit 1
fi
slim exec midgard-build sh -c 'ls -la /src/rathena/map-server'
