# Peças comuns do build-server.sh e do build-test.sh (#1823). Só para `source`: quem chama define slim() e FLAGS.
#
#   container_de_build <nome>        liga, religa ou cria o container. NOVO=1 se teve de criar (mande o source inteiro).
#                                    Chame sozinho na linha: com `||` ou `if` o set -e não vale dentro dele.
#   compila <nome> "<alvos>" <seg>   make em segundo plano, olhando a cada <seg> segundos. Deixa o resultado em RC.
#
# ccache: guarda cada .cpp compilado e só refaz aquele cujo conteúdo (com os cabeçalhos que ele usa) mudou. O Makefile do
# rAthena manda recompilar tudo quando qualquer .hpp muda; com o cache isso custa segundos. Container novo usa o
# volume `ragnarok-ccache`, que sobrevive se ele for recriado; o criado antes disso guarda o cache dentro dele mesmo.
# Um só aproveita o do outro se os pacotes e os fontes forem iguais (o ccache confere). Sem ccache, compila do jeito antigo.
# CCACHE_NODIRECT é obrigatório: o modo direto não enxerga `__has_include("selftest.cpp")` (treino.cpp) e trocaria o objeto do
# build de teste pelo do jogo, e vice-versa (#1824). Sem ele o ccache compara o código já preprocessado; custa segundos.
CCACHE_VOL=ragnarok-ccache
PACOTES='bash git make cmake gcc g++ zlib-dev mariadb-dev linux-headers "libunwind-dev~1.8.1" binutils'

container_de_build() {
    local nome=$1
    NOVO=0
    if ! slim exec "$nome" true >/dev/null 2>&1; then
        # Fechar o app só para o container: religado, ele volta com o /src e os .o do build anterior.
        if slim start "$nome" >/dev/null 2>&1 && slim exec "$nome" true >/dev/null 2>&1; then
            echo "==> $nome religado"
        else
            echo "==> criando o container de build ($nome)"
            slim rm -f "$nome" >/dev/null 2>&1 || true
            slim run -d --name "$nome" -v "$CCACHE_VOL:/ccache" -u root "ragnarokmac/rathena:20221005" sleep 604800 >/dev/null
            # O erro "busybox trigger exited 127" e ruido do sandbox: os pacotes instalam.
            slim exec "$nome" sh -c "apk add --no-cache $PACOTES >/tmp/apk.log 2>&1; command -v g++ >/dev/null"
            NOVO=1
        fi
    fi
    slim exec "$nome" sh -c 'mkdir -p /ccache; [ -x /usr/bin/ccache ] || apk add --no-cache ccache >/tmp/apk-ccache.log 2>&1; [ -x /usr/bin/ccache ]' \
        || echo "    (sem ccache: vai compilar tudo do jeito antigo)"
    # Script morto no meio deixa o make rodando no container: mandar fontes por cima misturaria os dois builds (#1834).
    local t0=$SECONDS avisou=0
    while slim exec "$nome" pgrep -x make </dev/null >/dev/null 2>&1; do
        [ "$avisou" = 1 ] || echo "==> um make antigo ainda roda no $nome: esperando ele acabar"
        avisou=1
        [ $((SECONDS - t0)) -lt 1200 ] || { echo "o make antigo do $nome não acaba: veja /tmp/make.log lá dentro" >&2; exit 1; }
        sleep 3
    done
}

compila() {
    local nome=$1 alvos=$2 espera=$3 t0=$SECONDS
    # O make roda solto no container e o script so acompanha: um exec de 10 min cai se a
    # conexao com a VM piscar. Se o app fechar no meio, rode de novo (o make continua de onde parou).
    # nice: com o jogo aberto, o servidor passa na frente. 4 de cada vez: até ~0,9 GB por arquivo.
    slim exec "$nome" sh -c 'rm -f /tmp/make.rc'
    slim exec "$nome" bash -c "exec </dev/null; cd /src/rathena && export $FLAGS && export PATH=/usr/lib/ccache/bin:\$PATH CCACHE_DIR=/ccache CCACHE_MAXSIZE=1G CCACHE_COMPILERCHECK=content CCACHE_NODIRECT=1 && { ccache -z >/dev/null 2>&1 || true; } && nohup nice -n 19 bash -c 'make -j4 $alvos >/tmp/make.log 2>&1; echo \$? >/tmp/make.rc' >/dev/null 2>&1 &"
    RC=""
    while [ -z "$RC" ]; do
        sleep "$espera"
        RC=$(slim exec "$nome" sh -c 'cat /tmp/make.rc 2>/dev/null' || { echo "a VM do app parou de responder (o app foi fechado?)" >&2; exit 1; })
    done
    echo "    make terminou em $((SECONDS - t0)) s (rc=$RC)"
    slim exec "$nome" sh -c 'CCACHE_DIR=/ccache ccache -s 2>/dev/null | grep -E "Hits|Misses" | head -2' || true
}
